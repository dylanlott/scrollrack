use std::{
    collections::BTreeMap,
    env,
    net::SocketAddr,
    path::PathBuf,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    body::Body,
    Json, Router,
    extract::{Request, State},
    http::StatusCode,
    response::{Html, IntoResponse, Response},
    routing::{any, get},
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use tokio::sync::Mutex;
use tower::ServiceExt;
use tower_http::{
    services::{ServeDir, ServeFile},
    trace::TraceLayer,
};

const DEFAULT_UPSTREAM: &str = "https://transactions.parmigiana.signet.sh/orders";
const DEFAULT_PORT: u16 = 3000;
const DEFAULT_UPSTREAM_SLEEP_MS: u64 = 1_000;

#[derive(Clone)]
struct AppState {
    client: Client,
    upstream_orders_url: String,
    upstream_sleep: Duration,
    orders_cache: Arc<Mutex<CachedOrdersState>>,
    static_root: PathBuf,
    dev_server_url: Option<String>,
}

#[derive(Debug)]
struct AppError {
    status: StatusCode,
    message: String,
}

#[derive(Debug, Default)]
struct CachedOrdersState {
    last_refresh: Option<Instant>,
    last_response: Option<OrdersResponse>,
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
    let upstream_sleep = Duration::from_millis(
        env::var("SCROLLRACK_ORDERS_CACHE_SLEEP_MS")
            .ok()
            .and_then(|value| value.parse::<u64>().ok())
            .unwrap_or(DEFAULT_UPSTREAM_SLEEP_MS),
    );
    let static_root = dist_dir();
    let dev_server_url = env::var("SCROLLRACK_DEV_SERVER_URL")
        .ok()
        .and_then(|value| normalize_dev_server_url(&value));
    let state = AppState {
        client: Client::builder().build()?,
        upstream_orders_url,
        upstream_sleep,
        orders_cache: Arc::new(Mutex::new(CachedOrdersState::default())),
        static_root,
        dev_server_url,
    };
    let upstream_sleep_ms = state.upstream_sleep.as_millis();
    let hot_reload_url = state.dev_server_url.clone();

    let app = Router::new()
        .route("/api/orders", get(get_orders))
        .route("/api/{*path}", any(block_unknown_api))
        .route("/bundles", any(block_cache_route))
        .route("/bundles/{*path}", any(block_cache_route))
        .route("/transactions", any(block_cache_route))
        .route("/transactions/{*path}", any(block_cache_route))
        .route("/orders", any(block_cache_route))
        .route("/orders/{*path}", any(block_cache_route))
        .fallback(any(serve_app))
        .with_state(state)
        .layer(TraceLayer::new_for_http());

    let address = SocketAddr::from(([127, 0, 0, 1], port));
    println!(
        "Scroll Rack listening on http://{} with upstream cache sleep {}ms",
        address,
        upstream_sleep_ms
    );
    if let Some(dev_server_url) = &hot_reload_url {
        println!(
            "Hot reload enabled: serving Vite dev shell from {} on the Scroll Rack origin",
            dev_server_url
        );
    }

    let listener = tokio::net::TcpListener::bind(address).await?;
    axum::serve(listener, app).await?;

    Ok(())
}

async fn get_orders(State(state): State<AppState>) -> Result<Json<OrdersResponse>, AppError> {
    let mut cache = state.orders_cache.lock().await;

    if let (Some(last_refresh), Some(last_response)) = (&cache.last_refresh, &cache.last_response) {
        if last_refresh.elapsed() < state.upstream_sleep {
            return Ok(Json(last_response.clone()));
        }
    }

    let fresh = fetch_upstream_orders(&state).await?;
    cache.last_refresh = Some(Instant::now());
    cache.last_response = Some(fresh.clone());

    Ok(Json(fresh))
}

async fn fetch_upstream_orders(state: &AppState) -> Result<OrdersResponse, AppError> {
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

    Ok(OrdersResponse {
        count: body.orders.len(),
        fetched_at: now_rfc3339()?,
        source: state.upstream_orders_url.clone(),
        next_cursor: body.next_cursor,
        orders: body.orders,
    })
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

async fn serve_app(State(state): State<AppState>, request: Request<Body>) -> Response {
    if let Some(dev_server_url) = &state.dev_server_url {
        return Html(dev_shell_html(dev_server_url)).into_response();
    }

    let static_root = state.static_root.clone();
    match ServeDir::new(&static_root)
        .not_found_service(ServeFile::new(static_root.join("index.html")))
        .oneshot(request)
        .await
    {
        Ok(response) => response.map(Body::new),
        Err(error) => {
            AppError {
                status: StatusCode::INTERNAL_SERVER_ERROR,
                message: format!("failed to serve static app shell: {error}"),
            }
            .into_response()
        }
    }
}

fn normalize_dev_server_url(candidate: &str) -> Option<String> {
    let trimmed = candidate.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }

    Some(trimmed.to_string())
}

fn dev_shell_html(dev_server_url: &str) -> String {
    format!(
        r#"<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1.0, viewport-fit=cover"
    />
    <title>Scroll Rack</title>
    <meta
      name="description"
      content="Scroll Rack is a live Signet Parmigiana orderbook with graphical analysis and a detailed order cache view."
    />
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="{0}/@vite/client"></script>
    <script type="module" src="{0}/src/main.tsx"></script>
  </body>
</html>
"#,
        dev_server_url
    )
}
