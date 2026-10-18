"""
render.py — DOCX to PDF conversion via headless LibreOffice.
"""
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from pathlib import Path


def _find_soffice() -> str | None:
    for candidate in ("soffice", "libreoffice", "/snap/bin/libreoffice"):
        found = shutil.which(candidate)
        if found:
            return found
    return None


def is_available() -> bool:
    """Return False: LibreOffice preview image rendering has been removed."""
    return False


def docx_to_pdf(docx_path: str, out_pdf_path: str) -> str:
    """
    Convert a .docx file to a .pdf file at out_pdf_path using headless LibreOffice.
    Uses ~/snap/libreoffice/current when present so Ubuntu Snap confinement can read/write files.
    """
    if not os.path.isfile(docx_path):
        raise FileNotFoundError(f"DOCX not found: {docx_path!r}")

    soffice = _find_soffice()
    if not soffice:
        raise RuntimeError("LibreOffice (soffice/libreoffice) is not installed or not on PATH.")

    snap_dir = Path.home() / "snap" / "libreoffice" / "current"
    work_parent = str(snap_dir) if snap_dir.is_dir() else None

    with tempfile.TemporaryDirectory(prefix="lo_pdf_", dir=work_parent) as work_dir:
        staged_docx = os.path.join(work_dir, "input.docx")
        shutil.copy2(docx_path, staged_docx)

        result = subprocess.run(
            [
                soffice,
                "--headless",
                f"-env:UserInstallation=file://{work_dir}/profile",
                "--convert-to",
                "pdf",
                "--outdir",
                work_dir,
                staged_docx,
            ],
            capture_output=True,
            text=True,
            timeout=120,
        )

        staged_pdf = os.path.join(work_dir, "input.pdf")
        if result.returncode != 0 or not os.path.isfile(staged_pdf):
            raise RuntimeError(
                f"LibreOffice PDF conversion failed (exit {result.returncode}): "
                f"{result.stderr or result.stdout}"
            )

        os.makedirs(os.path.dirname(os.path.abspath(out_pdf_path)), exist_ok=True)
        shutil.copy2(staged_pdf, out_pdf_path)

    return out_pdf_path


def render_docx(
    docx_path: str,
    out_dir: str,
    resolution: int = 100,
) -> list[str]:
    """Stub retained for API compatibility. Always returns empty list."""
    return []
