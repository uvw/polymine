//! Writes what the website reads from the engine: `core.json`, with each
//! tiling's complexity, neighbor counts, and preset boards, and one SVG per
//! tiling, a small board with one cell and its neighbors marked.
//!
//! `cargo run -p polymine-core --example site_data -- [--check] [dir]`
//!
//! The files go to `site/src/generated` unless another folder is named. With
//! `--check`, nothing is written: it fails when a file is missing, stale, or
//! left over, as CI runs it.

use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::path::Path;
use std::{fs, process};

use polymine_core::config::{MAX_SIDE, MIN_SIDE};
use polymine_core::{GameConfig, Level, Point, Tiling, TilingId};
use serde_json::json;

/// Cells in each picture, about a Beginner board's half, at a 4:3 aspect.
const PICTURE_CELLS: u32 = 48;
/// Board units per SVG unit. Cells are about one board unit wide, so one
/// decimal place at this scale keeps every edge in place.
const SCALE: f64 = 20.0;

fn id_of(value: impl serde::Serialize) -> String {
    serde_json::to_value(value)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .expect("ids serialize as strings")
}

fn core_json() -> String {
    let levels: Vec<_> = Level::PRESETS
        .iter()
        .map(|&level| json!({ "id": id_of(level), "density": level.mine_density() }))
        .collect();
    let tilings: Vec<_> = TilingId::ALL
        .iter()
        .map(|&id| {
            let mut neighbors = id.tiling().neighbor_counts();
            neighbors.sort_unstable();
            neighbors.dedup();
            let presets: BTreeMap<_, _> = Level::PRESETS
                .iter()
                .map(|&level| {
                    let c = GameConfig::preset(id, level);
                    (
                        id_of(level),
                        json!({ "cols": c.cols, "rows": c.rows, "mines": c.mines }),
                    )
                })
                .collect();
            json!({
                "id": id_of(id),
                "complexity": id.complexity(),
                "neighbors": neighbors,
                "presets": presets,
            })
        })
        .collect();
    let data = json!({
        "sides": { "min": MIN_SIDE, "max": MAX_SIDE },
        "levels": levels,
        "tilings": tilings,
    });
    serde_json::to_string_pretty(&data).expect("JSON values serialize") + "\n"
}

/// A coordinate in SVG units, with one decimal place. Adding zero turns `-0`
/// into `0`.
fn coord(v: f64) -> String {
    let text = format!("{:.1}", (v * SCALE * 10.0).round() / 10.0 + 0.0);
    text.strip_suffix(".0").unwrap_or(&text).to_owned()
}

fn path(polygons: &[Vec<Point>]) -> String {
    let mut d = String::new();
    for polygon in polygons {
        for (i, p) in polygon.iter().enumerate() {
            let sep = if i == 0 { "M" } else { " " };
            let _ = write!(d, "{sep}{} {}", coord(p.x), coord(p.y));
        }
        d.push('Z');
    }
    d
}

/// The cell to mark: the one with the most neighbors, all on the board, nearest
/// the middle.
fn focus(tiling: &Tiling, cols: u32, rows: u32) -> (u32, u32) {
    let on_board =
        |c: i64, r: i64| (0..i64::from(cols)).contains(&c) && (0..i64::from(rows)).contains(&r);
    let (mid_c, mid_r) = (f64::from(cols - 1) / 2.0, f64::from(rows - 1) / 2.0);
    let mut best = None;
    for row in 0..rows {
        for col in 0..cols {
            let offsets = tiling.neighbor_offsets(col, row);
            let inside = offsets.iter().all(|&(dc, dr)| {
                on_board(
                    i64::from(col) + i64::from(dc),
                    i64::from(row) + i64::from(dr),
                )
            });
            if !inside {
                continue;
            }
            let distance = (f64::from(col) - mid_c).hypot(f64::from(row) - mid_r);
            let key = (offsets.len(), -distance);
            if best.is_none_or(|(k, _): ((usize, f64), _)| key > k) {
                best = Some((key, (col, row)));
            }
        }
    }
    best.expect("a 48-cell board has an inner cell").1
}

fn svg(id: TilingId) -> String {
    let tiling = id.tiling();
    let (cols, rows) = tiling.dimensions_for(PICTURE_CELLS, 4.0 / 3.0);
    let (fc, fr) = focus(tiling, cols, rows);
    let neighbors: Vec<(u32, u32)> = tiling
        .neighbor_offsets(fc, fr)
        .iter()
        .map(|&(dc, dr)| ((fc as i32 + dc) as u32, (fr as i32 + dr) as u32))
        .collect();

    let (mut cells, mut marked) = (Vec::new(), Vec::new());
    let (mut min_x, mut min_y, mut max_x, mut max_y) = (f64::MAX, f64::MAX, f64::MIN, f64::MIN);
    for row in 0..rows {
        for col in 0..cols {
            let polygon = tiling.polygon(col, row);
            for p in &polygon {
                (min_x, min_y) = (min_x.min(p.x), min_y.min(p.y));
                (max_x, max_y) = (max_x.max(p.x), max_y.max(p.y));
            }
            if neighbors.contains(&(col, row)) {
                marked.push(polygon);
            } else if (col, row) != (fc, fr) {
                cells.push(polygon);
            }
        }
    }
    let focus_cell = [tiling.polygon(fc, fr)];
    // Half a stroke of margin, so the outer edges aren't clipped.
    let pad = 1.0 / SCALE;
    let view = [
        min_x - pad,
        min_y - pad,
        max_x - min_x + 2.0 * pad,
        max_y - min_y + 2.0 * pad,
    ]
    .map(coord)
    .join(" ");
    format!(
        concat!(
            "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"{view}\" stroke-width=\"1.5\" ",
            "stroke-linejoin=\"round\" stroke=\"#5b6475\">",
            "<path class=\"cell\" fill=\"#e3e6eb\" d=\"{cells}\"/>",
            "<path class=\"neighbor\" fill=\"#a9bdf2\" d=\"{marked}\"/>",
            "<path class=\"focus\" fill=\"#2f55d4\" d=\"{focus}\"/>",
            "</svg>\n"
        ),
        view = view,
        cells = path(&cells),
        marked = path(&marked),
        focus = path(&focus_cell),
    )
}

fn expected() -> BTreeMap<String, String> {
    let mut files = BTreeMap::from([("core.json".to_owned(), core_json())]);
    for id in TilingId::ALL {
        files.insert(format!("tilings/{}.svg", id_of(id)), svg(id));
    }
    files
}

fn main() {
    let mut check = false;
    let mut dir = "site/src/generated".to_owned();
    for arg in std::env::args().skip(1) {
        if arg == "--check" {
            check = true;
        } else {
            dir = arg;
        }
    }
    let dir = Path::new(&dir);
    let files = expected();

    if !check {
        fs::create_dir_all(dir.join("tilings")).expect("the output folder can be made");
        for (name, text) in &files {
            fs::write(dir.join(name), text).expect("the output files can be written");
        }
        println!("Wrote {} files to {}.", files.len(), dir.display());
        return;
    }

    let mut problems = Vec::new();
    for (name, text) in &files {
        match fs::read_to_string(dir.join(name)) {
            Ok(found) if found.replace("\r\n", "\n") == *text => {}
            Ok(_) => problems.push(format!("{name} is stale")),
            Err(_) => problems.push(format!("{name} is missing")),
        }
    }
    if let Ok(entries) = fs::read_dir(dir.join("tilings")) {
        for entry in entries.flatten() {
            let name = format!("tilings/{}", entry.file_name().to_string_lossy());
            if !files.contains_key(&name) {
                problems.push(format!("{name} is left over"));
            }
        }
    }
    if !problems.is_empty() {
        eprintln!("{} is out of date:", dir.display());
        for problem in &problems {
            eprintln!("  {problem}");
        }
        eprintln!("Run `cargo run -p polymine-core --example site_data` and commit the result.");
        process::exit(1);
    }
    println!("{} is up to date.", dir.display());
}
