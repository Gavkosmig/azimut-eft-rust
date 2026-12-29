use crate::engine::{Map, Pt};
use std::{cmp::Reverse, collections::BinaryHeap};

#[derive(Clone)]
pub struct Grid {
    pub id: String,
    w: usize,
    h: usize,
    cost: Vec<u8>,
}
impl Grid {
    pub fn new(map: &Map, w: usize, h: usize, cells: &str) -> Option<Self> {
        if !(2..=800).contains(&w)
            || !(2..=1000).contains(&h)
            || cells.len() != w * h
            || !cells.bytes().all(|c| matches!(c, b'0'..=b'6'))
        {
            return None;
        }
        Some(Self {
            id: map.id.clone(),
            w,
            h,
            cost: cells.bytes().map(|b| b - b'0').collect(),
        })
    }
    pub fn safer(&self, map: &Map, zones: &str, starts: &[Pt], paths: &[Vec<Pt>]) -> Option<Self> {
        if zones.len() != self.cost.len() {
            return None;
        }
        let mut grid = self.clone();
        for (cost, zone) in grid.cost.iter_mut().zip(zones.bytes()) {
            match zone {
                b'0' => (),
                b'1' if *cost == 0 => (),
                b'1' => *cost += 12,
                b'2' => *cost = 0,
                _ => return None,
            }
        }
        // Approximate forecast()'s blurred spawn circles and approach strokes in grid cells.
        let pixel = |p| {
            let [u, v] = map.pos(p);
            [u * self.w as f64, v * self.h as f64]
        };
        let scale = self.w as f64 / 600.;
        for &p in starts {
            grid.heat(pixel(p), 24. * scale, 8.);
        }
        let step = (8. * scale).max(1.);
        for path in paths {
            let mut offset = 0.;
            for segment in path.windows(2) {
                let [x, y] = pixel(segment[0]);
                let [u, v] = pixel(segment[1]);
                let len = (u - x).hypot(v - y);
                while offset < len {
                    let t = offset / len;
                    grid.heat([x + (u - x) * t, y + (v - y) * t], 16. * scale, 2.);
                    offset += step;
                }
                offset -= len;
            }
        }
        Some(grid)
    }

    fn heat(&mut self, [x, y]: Pt, radius: f64, weight: f64) {
        for j in (y - radius) as usize..self.h.min((y + radius).ceil() as usize) {
            for i in (x - radius) as usize..self.w.min((x + radius).ceil() as usize) {
                let cost = &mut self.cost[j * self.w + i];
                if *cost != 0 {
                    let d2 = (i as f64 + 0.5 - x).powi(2) + (j as f64 + 0.5 - y).powi(2);
                    let extra = (weight * (1. - d2 / radius.powi(2))).round().max(0.) as u8;
                    *cost = (*cost + extra).min(36);
                }
            }
        }
    }

    // Return the cell and whether it actually contains the requested point.
    fn nearest(&self, map: &Map, p: Pt) -> Option<(usize, bool)> {
        let [u, v] = map.pos(p);
        if ![u, v].iter().all(|c| (0.0..=1.0).contains(c)) {
            return None;
        }
        let (x, y) = ((u * self.w as f64) as usize, (v * self.h as f64) as usize);
        // Some goals are inside a building. Snap to a nearby accessible cell only.
        let mut best = None;
        for r in 0..=7 {
            for j in y.saturating_sub(r)..=(y + r).min(self.h - 1) {
                for i in x.saturating_sub(r)..=(x + r).min(self.w - 1) {
                    let k = j * self.w + i;
                    if self.cost[k] != 0 {
                        let score = (i.abs_diff(x).pow(2) + j.abs_diff(y).pow(2), k);
                        best = Some(best.map_or(score, |b| score.min(b)));
                    }
                }
            }
            if best.is_some() {
                break;
            }
        }
        best.map(|(distance, k)| (k, distance == 0))
    }
    fn world(&self, map: &Map, i: usize) -> Pt {
        let (mut u, mut v) = (
            ((i % self.w) as f64 + 0.5) / self.w as f64,
            ((i / self.w) as f64 + 0.5) / self.h as f64,
        );
        if map.rot == 90 {
            (u, v) = (v, 1. - u);
        }
        let [l, t, r, b] = map.bounds;
        [l + u * (r - l), t + v * (b - t)]
    }

    // One destination uses A*. Multiple sources build a shared tree for the heat layer.
    fn search(&self, roots: &[usize], target: Option<usize>) -> Vec<usize> {
        let mut prev = vec![usize::MAX; self.cost.len()];
        let mut best = vec![u32::MAX; self.cost.len()];
        let mut heap = BinaryHeap::new();
        let w = self.w;
        for &root in roots {
            prev[root] = root;
            best[root] = 0;
            heap.push(Reverse((0, 0, root)));
        }
        while let Some(Reverse((_, d, i))) = heap.pop() {
            if d != best[i] {
                continue;
            }
            if Some(i) == target {
                break;
            }
            let (x, y) = (i % w, i / w);
            for ny in y.saturating_sub(1)..=(y + 1).min(self.h - 1) {
                for nx in x.saturating_sub(1)..=(x + 1).min(w - 1) {
                    let j = ny * w + nx;
                    if self.cost[j] == 0 || j == i {
                        continue;
                    }
                    let diag = x != nx && y != ny;
                    if diag && (self.cost[y * w + nx] == 0 || self.cost[ny * w + x] == 0) {
                        continue;
                    }
                    let next =
                        d + u32::from(self.cost[i] + self.cost[j]) * if diag { 14 } else { 10 };
                    if next >= best[j] {
                        continue;
                    }
                    let h = target.map_or(0, |t| {
                        let (a, b) = (nx.abs_diff(t % w), ny.abs_diff(t / w));
                        (20 * a.max(b) + 8 * a.min(b)) as u32
                    });
                    best[j] = next;
                    prev[j] = i;
                    heap.push(Reverse((next + h, next, j)));
                }
            }
        }
        prev
    }
    fn trace(&self, map: &Map, prev: &[usize], mut i: usize, limit: usize) -> Vec<Pt> {
        if prev[i] == usize::MAX {
            return vec![];
        }
        let mut points = vec![self.world(map, i)];
        let mut last = 0;
        for _ in 0..limit {
            let j = prev[i];
            if j == i {
                break;
            }
            let step = j as isize - i as isize;
            if step == last {
                points.pop();
            }
            points.push(self.world(map, j));
            last = step;
            i = j;
        }
        points
    }
    pub fn route(&self, map: &Map, from: Pt, to: Pt) -> Vec<Pt> {
        let (Some((a, at_start)), Some((b, at_end))) =
            (self.nearest(map, from), self.nearest(map, to))
        else {
            return vec![];
        };
        if a == b {
            return if at_start && at_end {
                vec![from, to]
            } else {
                vec![]
            };
        }
        let tree = self.search(&[b], Some(a));
        let mut pts = self.trace(map, &tree, a, self.cost.len());
        if !pts.is_empty() && at_start {
            pts.insert(0, from);
        }
        if !pts.is_empty() && at_end {
            pts.push(to);
        }
        pts
    }
    pub fn directions(&self, map: &Map, starts: &[Pt], hubs: &[Pt]) -> Vec<Vec<Pt>> {
        let roots: Vec<_> = hubs
            .iter()
            .filter_map(|&p| self.nearest(map, p).map(|v| v.0))
            .collect();
        if roots.is_empty() || starts.is_empty() {
            return vec![];
        }
        let tree = self.search(&roots, None);
        starts
            .iter()
            .filter_map(|&p| self.nearest(map, p))
            .map(|(start, _)| self.trace(map, &tree, start, self.w.min(self.h) / 3))
            .filter(|p| p.len() > 1)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn map() -> Map {
        Map {
            id: "test".into(),
            name: String::new(),
            bounds: [0., 0., 5., 5.],
            rot: 180,
        }
    }
    #[test]
    fn switching_modes_does_not_reuse_an_unsafe_evacuation_path() {
        let mut catalog = crate::engine::Catalog::load();
        let barrier = "0000020000".repeat(5);
        catalog
            .terrain("customs", 10, 5, &"1".repeat(50), &barrier)
            .unwrap();
        let plan = |safe: bool| {
            let request = serde_json::from_value(serde_json::json!({
                "map": "customs", "origin": [600, -86], "side": "pmc",
                "readExits": ["Перекресток"], "roads": true, "safe": safe
            }))
            .unwrap();
            catalog.plan(&request)
        };
        assert_eq!(plan(false)["evac"]["roads"], true);
        let safe = plan(true);
        assert_eq!(safe["evac"]["roads"], false);
        assert!(safe["order"][0]["path"].is_null());
        assert_eq!(plan(false)["evac"]["roads"], true);
    }

    #[test]
    fn safe_grid_blocks_hazards_but_allows_unavoidable_boss_zones() {
        let m = map();
        let road = "1111100000000000000000000";
        let grid = Grid::new(&m, 5, 5, road).unwrap();
        let route = |g: &Grid| g.route(&m, [0.5, 0.5], [4.5, 0.5]);
        let safe = |zones: &str| grid.safer(&m, zones, &[], &[]);
        assert!(route(&safe("0020000000000000000000000").unwrap()).is_empty());
        assert!(!route(&safe("0010000000000000000000000").unwrap()).is_empty());
        assert!(!route(&grid).is_empty());
        assert!(safe("000").is_none());
        assert!(safe(&"9".repeat(25)).is_none());
    }

    #[test]
    fn safe_grid_detours_around_bosses_spawns_and_approaches() {
        let m = map();
        let cells = "1".repeat(100 * 100);
        let grid = Grid::new(&m, 100, 100, &cells).unwrap();
        let route = |g: &Grid| g.route(&m, [0.1, 2.525], [4.9, 2.525]);
        let safe = |zones: &str, starts: &[Pt], lines: &[Vec<Pt>]| {
            grid.safer(&m, zones, starts, lines).unwrap()
        };
        let clear = "0".repeat(100 * 100);
        let mut boss = clear.clone();
        boss.replace_range(5040..5060, &"1".repeat(20));
        for g in [
            safe(&boss, &[], &[]),
            safe(&clear, &[[2.5, 2.5]], &[]),
            safe(&clear, &[], &[vec![[1., 2.5], [4., 2.5]]]),
        ] {
            let path = route(&g);
            assert!(path.iter().any(|p| (p[1] - 2.525).abs() > 0.04));
        }
        assert!(route(&grid).iter().all(|p| (p[1] - 2.525).abs() < 0.04));
    }

    #[test]
    fn bridge_and_no_cutting_corners() {
        let grid = Grid::new(&map(), 5, 5, "3303333033111113303333033").unwrap();
        let route = grid.route(&map(), [0.5, 0.5], [4.5, 0.5]);
        assert!(route
            .windows(2)
            .any(|s| s[0][1] == 2.5 && s[1][1] == 2.5 && s[0][0] < 2.5 && s[1][0] > 2.5));
        let blocked = Grid::new(&map(), 2, 2, "1001").unwrap();
        assert!(blocked.route(&map(), [1., 1.], [4., 4.]).is_empty());
    }
    #[test]
    fn blocked_endpoints_are_not_part_of_the_confirmed_route() {
        let grid = Grid::new(&map(), 5, 5, "1000000000000000000000000").unwrap();
        assert!(grid.route(&map(), [0.5, 0.5], [4.5, 4.5]).is_empty());
        let grid = Grid::new(&map(), 5, 5, "1111100000000000000000000").unwrap();
        let road = grid.route(&map(), [0.5, 2.5], [4.5, 4.5]);
        assert_eq!(road.first(), Some(&[0.5, 0.5]));
        assert_eq!(road.last(), Some(&[4.5, 0.5]));
    }
    #[test]
    fn prefer_road_to_direct_line_and_rotate() {
        let mut m = map();
        let grid = Grid::new(&m, 5, 5, "3333311111333333333333333").unwrap();
        assert!(grid
            .route(&m, [0.5, 0.5], [4.5, 0.5])
            .iter()
            .any(|p| p[1] == 1.5));
        m.rot = 90;
        assert!(grid
            .route(&m, [0.5, 4.5], [0.5, 0.5])
            .iter()
            .any(|p| p[0] == 1.5));
        assert!(Grid::new(&m, 5, 5, "999").is_none());
    }
}
