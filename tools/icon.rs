// Rasterize the same compass used by the window header into an ICO.
use std::io::Write;
fn pixel(x: f64, y: f64) -> [u8; 4] {
    let edge = (x.abs() - 13.).max(0.).hypot((y.abs() - 13.).max(0.));
    if edge > 7. {
        return [0; 4];
    }
    let (x, y) = (x.abs() / 0.8, y / 0.8 + 20.);
    let arrow = y >= 1. + x * 35. / 19. && y <= 26. + x * 10. / 19.;
    let hole = y >= 12. + x * 2. && y <= 22. + x * 4. / 7.;
    if (arrow && !hole) || ((y - 35.).abs() + x * 0.8 <= 4.) {
        [123, 248, 209, 255]
    } else {
        [17, 19, 16, 255]
    }
}
fn main() {
    let sizes = [16u32, 32, 48, 64, 128];
    let mut out = vec![0, 0, 1, 0, sizes.len() as u8, 0];
    let mut images = vec![];
    for n in sizes {
        let start = images.len();
        for word in [40, n, 2 * n, 0x200001, 0, 4 * n * n, 0, 0, 0, 0] {
            images.extend(word.to_le_bytes())
        }
        for j in (0..n).rev() {
            for i in 0..n {
                let at = |i: u32, k: u32| (i as f64 + (k as f64 + 0.5) / 4.) * 40. / n as f64 - 20.;
                let mut c = [0u32; 4];
                for dy in 0..4 {
                    for dx in 0..4 {
                        let p = pixel(at(i, dx), at(j, dy));
                        for k in 0..4 {
                            c[k] += p[k] as u32;
                        }
                    }
                }
                images.extend(c.map(|v| (v / 16) as u8));
            }
        }
        images.resize(images.len() + ((n + 31) / 32 * 4 * n) as usize, 0);
        out.extend([n as u8, n as u8, 0, 0, 1, 0, 32, 0]);
        out.extend(((images.len() - start) as u32).to_le_bytes());
        out.extend(((6 + 16 * sizes.len() + start) as u32).to_le_bytes());
    }
    out.extend(images);
    std::fs::File::create("assets/Navigator.ico")
        .unwrap()
        .write_all(&out)
        .unwrap();
}
