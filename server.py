#!/usr/bin/env python3
"""
Servidor local para gestionar sandboxes y autenticaciones de Zoho CRM MCP.
Uso:
  python3 zoho-mcp-manager/server.py
"""

import json
import shutil
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

PORT = 4173
ROOT_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = ROOT_DIR / "public"
SANDBOXES_FILE = ROOT_DIR.parent / ".agents" / "zoho_sandboxes.json"
MCP_CONFIG_FILE = Path.home() / ".gemini" / "config" / "mcp_config.json"


def load_json(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)


def save_json(path: Path, data: dict) -> None:
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def get_running_mcp_pids() -> list[str]:
    res = subprocess.run(
        ["pgrep", "-f", "mcp-remote.*zohomcp\\.com"],
        capture_output=True,
        text=True,
    )
    if res.returncode == 0:
        return [line.strip() for line in res.stdout.splitlines() if line.strip()]
    return []


def restart_zoho_mcp_process() -> dict:
    res = subprocess.run(
        ["pkill", "-f", "mcp-remote.*zohomcp\\.com"],
        capture_output=True,
        text=True,
    )
    if res.returncode == 0:
        return {"ok": True, "message": "Proceso mcp-remote detenido. Recarga MCP en Antigravity."}
    if res.returncode == 1:
        return {"ok": True, "message": "No había procesos mcp-remote ejecutándose."}
    return {"ok": False, "message": res.stderr.strip() or "Error al detener proceso."}


def build_status() -> dict:
    catalog = load_json(SANDBOXES_FILE)
    mcp_cfg = load_json(MCP_CONFIG_FILE)
    zoho_cfg = mcp_cfg.get("mcpServers", {}).get("zoho", {})
    args = zoho_cfg.get("args", [])
    current_url = args[1] if len(args) > 1 else ""
    current_auth_dir = zoho_cfg.get("env", {}).get("MCP_REMOTE_CONFIG_DIR", "")

    sandboxes = {}
    for key, info in catalog.get("sandboxes", {}).items():
        auth_dir = info.get("auth_dir")
        auth_exists = bool(auth_dir and Path(auth_dir).exists())
        auth_files = 0
        if auth_exists:
            auth_files = sum(1 for p in Path(auth_dir).rglob("*") if p.is_file())
        sandboxes[key] = {
            **info,
            "auth_exists": auth_exists,
            "auth_files": auth_files,
        }

    return {
        "active_sandbox": catalog.get("active_sandbox"),
        "current_url": current_url,
        "current_auth_dir": current_auth_dir,
        "running_pids": get_running_mcp_pids(),
        "sandboxes": sandboxes,
    }


def switch_sandbox(target: str) -> tuple[int, dict]:
    catalog = load_json(SANDBOXES_FILE)
    sandboxes = catalog.get("sandboxes", {})
    if target not in sandboxes:
        return 400, {"ok": False, "error": f"Sandbox '{target}' no encontrado."}

    sb = sandboxes[target]
    mcp_url = sb.get("mcp_url")
    if not mcp_url:
        return 400, {"ok": False, "error": f"El sandbox '{target}' no tiene mcp_url configurada."}

    mcp_cfg = load_json(MCP_CONFIG_FILE)
    zoho_cfg = mcp_cfg.setdefault("mcpServers", {}).setdefault("zoho", {})
    args = zoho_cfg.get("args", [])
    if len(args) >= 2:
        args[1] = mcp_url
    else:
        zoho_cfg["args"] = [
            "/Users/arnold/.npm/_npx/705d23756ff7dacc/node_modules/mcp-remote/dist/client.js",
            mcp_url,
        ]

    env = zoho_cfg.setdefault("env", {})
    if sb.get("auth_dir"):
        env["MCP_REMOTE_CONFIG_DIR"] = sb["auth_dir"]

    catalog["active_sandbox"] = target
    save_json(MCP_CONFIG_FILE, mcp_cfg)
    save_json(SANDBOXES_FILE, catalog)
    restart_info = restart_zoho_mcp_process()
    return 200, {
        "ok": True,
        "active_sandbox": target,
        "restart": restart_info,
        "status": build_status(),
    }


def clear_auth(target: str) -> tuple[int, dict]:
    catalog = load_json(SANDBOXES_FILE)
    sb = catalog.get("sandboxes", {}).get(target)
    if not sb:
        return 400, {"ok": False, "error": f"Sandbox '{target}' no encontrado."}

    auth_dir = sb.get("auth_dir")
    if not auth_dir:
        return 400, {"ok": False, "error": f"El sandbox '{target}' no tiene auth_dir configurado."}

    path = Path(auth_dir)
    if path.exists():
        shutil.rmtree(path)
    return 200, {
        "ok": True,
        "message": f"Credenciales eliminadas en {auth_dir}. Al recargar MCP se pedirá nuevo login OAuth.",
        "status": build_status(),
    }


class Handler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, path: Path, content_type: str) -> None:
        if not path.exists():
            self.send_error(404, "Not found")
            return
        data = path.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _read_body_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw else {}

    def do_GET(self) -> None:
        parsed = urlparse(self.path).path
        if parsed == "/api/status":
            self._send_json(200, build_status())
        elif parsed == "/" or parsed == "/index.html":
            self._send_file(PUBLIC_DIR / "index.html", "text/html; charset=utf-8")
        elif parsed == "/styles.css":
            self._send_file(PUBLIC_DIR / "styles.css", "text/css; charset=utf-8")
        elif parsed == "/app.js":
            self._send_file(PUBLIC_DIR / "app.js", "application/javascript; charset=utf-8")
        else:
            self.send_error(404, "Not found")

    def do_POST(self) -> None:
        parsed = urlparse(self.path).path
        body = self._read_body_json()
        if parsed == "/api/switch":
            code, resp = switch_sandbox(body.get("sandbox", ""))
            self._send_json(code, resp)
        elif parsed == "/api/restart":
            resp = restart_zoho_mcp_process()
            self._send_json(200, {**resp, "status": build_status()})
        elif parsed == "/api/clear-auth":
            code, resp = clear_auth(body.get("sandbox", ""))
            self._send_json(code, resp)
        else:
            self.send_error(404, "Not found")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Zoho MCP Manager corriendo en http://127.0.0.1:{PORT}")
    server.serve_forever()
