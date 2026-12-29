use serde_json::{json, Value};
use std::{fs, path::Path};
use windows::{
    core::HSTRING,
    Globalization::Language,
    Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapPixelFormat},
    Media::Ocr::OcrEngine,
    Security::Cryptography::CryptographicBuffer,
    Storage::Streams::InMemoryRandomAccessStream,
    Win32::System::WinRT::{RoInitialize, RoUninitialize, RO_INIT_MULTITHREADED},
};

const LIMIT: u64 = 32 * 1024 * 1024;
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;

// Called only on demand. Never accept an arbitrary path from the web view.
fn latest(dir: &Path) -> Result<Value> {
    let (modified, path) = dir
        .read_dir()?
        .flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !path.extension()?.eq_ignore_ascii_case("png") || !entry.file_type().ok()?.is_file()
            {
                return None;
            }
            let meta = entry.metadata().ok()?;
            Some((meta.modified().ok()?, path))
        })
        .max()
        .ok_or("Нет PNG в папке снимков EFT")?;
    if fs::metadata(&path)?.len() > LIMIT {
        return Err("Размер снимка больше 32 МБ".into());
    }
    let bytes = fs::read(&path)?;
    if !bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("Снимок ещё не записан или повреждён".into());
    }
    let buf = CryptographicBuffer::CreateFromByteArray(&bytes)?;
    let data = CryptographicBuffer::EncodeToBase64String(&buf)?;
    let time = modified.duration_since(std::time::UNIX_EPOCH)?.as_millis() as u64;
    Ok(json!({"image":data.to_string(),"time":time}))
}

fn recognize(data: &str, language: &str) -> Result<Value> {
    if data.is_empty() || data.len() > 12 * 1024 * 1024 {
        return Err("Выделите меньшую область".into());
    }
    let lang = Language::CreateLanguage(&HSTRING::from(if language == "en" {
        "en-US"
    } else {
        "ru-RU"
    }))?;
    if !OcrEngine::IsLanguageSupported(&lang)? {
        return Err("В Windows нет OCR для выбранного языка. Установите языковой пакет с распознаванием текста или смените язык.".into());
    }
    let engine = OcrEngine::TryCreateFromLanguage(&lang)?;
    let buf = CryptographicBuffer::DecodeFromBase64String(&HSTRING::from(data))?;
    let stream = InMemoryRandomAccessStream::new()?;
    stream.WriteAsync(&buf)?.get()?;
    stream.Seek(0)?;
    let decoder = BitmapDecoder::CreateAsync(&stream)?.get()?;
    let limit = OcrEngine::MaxImageDimension()?.min(4096);
    if decoder.PixelWidth()? > limit || decoder.PixelHeight()? > limit {
        return Err("Слишком большой фрагмент для OCR".into());
    }
    let image = decoder
        .GetSoftwareBitmapConvertedAsync(BitmapPixelFormat::Bgra8, BitmapAlphaMode::Ignore)?
        .get()?;
    let lines = engine.RecognizeAsync(&image)?.get()?.Lines()?;
    let mut result = Vec::new();
    for i in 0..lines.Size()?.min(500) {
        let line = lines.GetAt(i)?;
        let words = line.Words()?;
        let mut row = Vec::new();
        for j in 0..words.Size()?.min(80) {
            let word = words.GetAt(j)?;
            let r = word.BoundingRect()?;
            row.push(json!([
                word.Text()?.to_string(),
                r.X,
                r.Y,
                r.Width,
                r.Height
            ]));
        }
        if !row.is_empty() {
            result.push(row)
        }
    }
    Ok(json!({"lines":result}))
}

pub fn job(msg: &Value, dir: &Path) -> Value {
    let work = || -> Result<Value> {
        unsafe { RoInitialize(RO_INIT_MULTITHREADED)? };
        let r = if msg["cmd"] == "ocrLatest" {
            latest(dir)
        } else {
            recognize(
                msg["data"].as_str().unwrap_or_default(),
                msg["lang"].as_str().unwrap_or_default(),
            )
        };
        unsafe { RoUninitialize() };
        r
    };
    let mut result =
        work().unwrap_or_else(|e| json!({"error":format!("Не удалось прочитать снимок. {e}")}));
    result["requestId"] = msg["requestId"].clone();
    result["event"] = json!("ocr");
    result
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn invalid_image_is_rejected() {
        let msg = json!({"cmd":"ocr","data":"not an image","lang":"ru","requestId":7});
        let result = job(&msg, Path::new("."));
        assert!(result["error"].is_string());
        assert_eq!(result["requestId"], 7);
        assert!(recognize("", "ru").is_err());
    }
}
