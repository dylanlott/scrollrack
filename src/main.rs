use std::{env, net::SocketAddr, path::PathBuf};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::get,
};
use reqwest::Client;
use serde::Serialize;
use serde_json::Value;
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

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct OrdersResponse {
    count: usize,
    fetched_at: String,
    source: String,
    orders: Vec<Value>,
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
    let upstream_orders_url = env::var("SCROLLRACK_UPSTREAM_ORDERS_URL")
        .unwrap_or_else(|_| DEFAULT_UPSTREAM.to_string());
    let state = AppState {
        client: Client::builder().build()?,
        upstream_orders_url,
    };

    let static_root = dist_dir();
    let app = Router::new()
        .route("/api/orders", get(get_orders))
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

    let body = response.json::<Value>().await.map_err(|error| AppError {
        status: StatusCode::BAD_GATEWAY,
        message: format!("upstream orders cache returned invalid JSON: {error}"),
    })?;

    let orders = body
        .get("orders")
        .and_then(Value::as_array)
        .cloned()
        .unwrap_or_default();

    Ok(Json(OrdersResponse {
        count: orders.len(),
        fetched_at: chrono_like_now(),
        source: state.upstream_orders_url,
        orders,
    }))
}

fn dist_dir() -> PathBuf {
    env::current_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("dist")
}

fn chrono_like_now() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};

    let duration = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();

    format!("{}", duration.as_secs())
}
