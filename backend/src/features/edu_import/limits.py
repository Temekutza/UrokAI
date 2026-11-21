from __future__ import annotations

PILOT_MAX_FILES = 30
PILOT_MAX_UNCOMPRESSED = 300 * 1024 * 1024
PILOT_MAX_SINGLE = 40 * 1024 * 1024
PILOT_MAX_PDF_PAGES = 100
MAX_COMPRESSION_RATIO = 80
MAX_ARCHIVE_DEPTH = 2
MAX_ENTRIES = 200_000

EXECUTABLE_EXTENSIONS = {
    "exe", "dll", "bat", "cmd", "com", "scr", "msi", "apk", "js", "vbs", "ps1",
    "sh", "jar", "hta", "lnk", "iso", "img",
}
