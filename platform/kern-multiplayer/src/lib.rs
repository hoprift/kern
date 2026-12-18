//! Shared transport limits and clocks for Kern multiplayer servers.
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use std::time::{Duration, Instant};

pub fn upgrade(ws: WebSocketUpgrade) -> WebSocketUpgrade {
    ws.max_frame_size(4096).max_message_size(4096)
}

pub async fn send(socket: &mut WebSocket, message: Message) -> bool {
    matches!(
        tokio::time::timeout(Duration::from_secs(4), socket.send(message)).await,
        Ok(Ok(()))
    )
}

#[derive(Debug)]
pub struct Budget {
    last: Instant,
    tokens: f64,
    burst: f64,
    rate: f64,
}
impl Budget {
    pub fn new(burst: u32, rate: u32) -> Self {
        Self {
            last: Instant::now(),
            tokens: burst.into(),
            burst: burst.into(),
            rate: rate.into(),
        }
    }
    pub fn idle(&self) -> Duration {
        self.last.elapsed()
    }
    pub fn admit(&mut self) -> bool {
        let now = Instant::now();
        self.tokens = (self.tokens + (now - self.last).as_secs_f64() * self.rate).min(self.burst);
        self.last = now;
        if self.tokens < 1.0 {
            return false;
        }
        self.tokens -= 1.0;
        true
    }
}

pub fn interval(period: Duration) -> tokio::time::Interval {
    let mut timer = tokio::time::interval(period);
    timer.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
    timer
}

#[cfg(test)]
mod tests {
    #[test]
    fn bounded_burst() {
        let mut budget = super::Budget::new(2, 0);
        assert!(budget.admit() && budget.admit());
        assert!(!budget.admit());
    }
}
