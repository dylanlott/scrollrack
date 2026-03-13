use std::{collections::BTreeMap, env, net::SocketAddr, path::PathBuf};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{any, get},
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use tower_http::{
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

const DEFAULT_UPSTREAM: &str = "https://transactions.parmigiana.signet.sh/orders";
const DEFAULT_PORT: u16 = 3000;

#[derive(Clone)]
struct AppState {
    client: Client,
    upstream_orders_url: String,
}

#[derive(Debug)]
struct AppError {
    status: StatusCode,
    message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheOrdersResponse {
    #[serde(default)]
    orders: Vec<CacheOrder>,
    #[serde(default)]
    next_cursor: Option<CacheCursor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheCursor {
    #[serde(default)]
    id: Option<String>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheOrder {
    #[serde(default)]
    permit: Option<CachePermit>,
    #[serde(default)]
    owner: Option<String>,
    #[serde(default)]
    signature: Option<String>,
    #[serde(default)]
    outputs: Vec<CacheOutput>,
    #[serde(default)]
    created_at: Option<String>,
    #[serde(default)]
    updated_at: Option<String>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CachePermit {
    #[serde(default)]
    permitted: Vec<TokenPermission>,
    #[serde(default)]
    nonce: Option<String>,
    #[serde(default)]
    deadline: Option<String>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct TokenPermission {
    #[serde(default)]
    token: Option<String>,
    #[serde(default)]
    amount: Option<String>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheOutput {
    #[serde(default)]
    token: Option<String>,
    #[serde(default)]
    amount: Option<String>,
    #[serde(default)]
    recipient: Option<String>,
    #[serde(default)]
    chain_id: Option<u32>,
    #[serde(flatten)]
    extra: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OrdersResponse {
    count: usize,
    fetched_at: String,
    source: String,
    next_cursor: Option<CacheCursor>,
    orders: Vec<CacheOrder>,
}

#[derive(Serialize)]
struct ErrorResponse {
    error: String,
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        (self.status, Json(ErrorResponse { error: self.message })).into_response()
    }
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let port = env::var("PORT")
        .ok()
        .and_then(|value| value.parse::<u16>().ok())
        .unwrap_or(DEFAULT_PORT);
    let upstream_orders_url = validate_upstream_orders_url(
        &env::var("SCROLLRACK_UPSTREAM_ORDERS_URL").unwrap_or_else(|_| DEFAULT_UPSTREAM.to_string()),
    )
    .map_err(|message| std::io::Error::new(std::io::ErrorKind::InvalidInput, message))?;
    let state = AppState {
        client: Client::builder().build()?,
        upstream_orders_url,
    };

    let static_root = dist_dir();
    let app = Router::new()
        .route("/api/orders", get(get_orders))
        .route("/api/{*path}", any(block_unknown_api))
        .route("/bundles", any(block_cache_route))
        .route("/bundles/{*path}", any(block_cache_route))
        .route("/transactions", any(block_cache_route))
        .route("/transactions/{*path}", any(block_cache_route))
        .route("/orders", any(block_cache_route))
        .route("/orders/{*path}", any(block_cache_route))
        .with_state(state)
        .fallback_service(
            ServeDir::new(&static_root).not_found_service(ServeFile::new(static_root.join("index.html"))),
        )
        .layer(TraceLayer::new_for_http());

    let address = SocketAddr::from(([127, 0, 0, 1], port));
    println!("Scroll Rack listening on http://{}", address);

    let listener = tokio::net::TcpListener::bind(address).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

async fn get_orders(State(state): State<AppState>) -> Result<Json<OrdersResponse>, AppError> {
    let response = state
        .client
        .get(&state.upstream_orders_url)
        .header("accept", "application/json")
        .send()
        .await
        .map_err(|error| AppError {
            status: StatusCode::BAD_GATEWAY,
            message: format!("failed to reach upstream orders cache: {error}"),
        })?;

    let status = response.status();

    if !status.is_success() {
        return Err(AppError {
            status: StatusCode::BAD_GATEWAY,
            message: format!("upstream orders cache returned {status}"),
        });
    }

    let body = response
        .json::<CacheOrdersResponse>()
        .await
        .map_err(|error| AppError {
            status: StatusCode::BAD_GATEWAY,
            message: format!("upstream orders cache returned invalid JSON: {error}"),
        })?;

    Ok(Json(OrdersResponse {
        count: body.orders.len(),
        fetched_at: now_rfc3339()?,
        source: state.upstream_orders_url,
        next_cursor: body.next_cursor,
        orders: body.orders,
    }))
}

fn dist_dir() -> PathBuf {
    env::current_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("dist")
}

fn now_rfc3339() -> Result<String, AppError> {
    OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .map_err(|error| AppError {
            status: StatusCode::INTERNAL_SERVER_ERROR,
            message: format!("failed to format server timestamp: {error}"),
        })
}

fn validate_upstream_orders_url(candidate: &str) -> Result<String, String> {
    if candidate.contains("/bundles") {
        return Err("SCROLLRACK_UPSTREAM_ORDERS_URL must point to the orders cache, not bundles".to_string());
    }

    if !candidate.ends_with("/orders") {
        return Err("SCROLLRACK_UPSTREAM_ORDERS_URL must end with /orders".to_string());
    }

    Ok(candidate.to_string())
}

async fn block_unknown_api() -> impl IntoResponse {
    (
        StatusCode::NOT_FOUND,
        Json(ErrorResponse {
            error: "unknown Scroll Rack API route".to_string(),
        }),
    )
}

async fn block_cache_route() -> impl IntoResponse {
    (
        StatusCode::GONE,
        Json(ErrorResponse {
            error: "Scroll Rack does not proxy bundles or raw cache routes directly; use /api/orders".to_string(),
        }),
    )
}
