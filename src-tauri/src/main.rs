// VN Reel — điểm vào desktop; toàn bộ logic nằm ở lib.rs để dùng
// chung với bản Android (mobile_entry_point).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    vn_reel_lib::run();
}
