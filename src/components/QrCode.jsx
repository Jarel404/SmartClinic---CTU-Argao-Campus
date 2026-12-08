import { useEffect, useState } from "react";

// Draws a QR code for `text` as an image, so it also prints cleanly with the document.
export default function QrCode({ text, size = 110, label = "QR code" }) {
  const [src, setSrc] = useState("");

  useEffect(() => {
    let active = true;
    import("qrcode")
      .then((QRCode) => QRCode.toDataURL(text, { width: size * 3, margin: 1, errorCorrectionLevel: "M" }))
      .then((url) => active && setSrc(url))
      .catch(() => active && setSrc(""));
    return () => { active = false; };
  }, [text, size]);

  if (!src) return <span style={{ display: "inline-block", width: size, height: size }} aria-hidden="true" />;
  return <img src={src} width={size} height={size} alt={label} style={{ display: "block", imageRendering: "pixelated" }} />;
}
