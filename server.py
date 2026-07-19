import os
import sys
import json
import sqlite3
import re
import urllib.parse
from http.server import HTTPServer, BaseHTTPRequestHandler

# Port configuration
PORT = 14888

# Protobuf Varint reader
def read_varint(data, pos):
    result = 0
    shift = 0
    while True:
        if pos >= len(data):
            raise IndexError("Varint overflow")
        b = data[pos]
        result |= (b & 0x7f) << shift
        pos += 1
        if not (b & 0x80):
            break
        shift += 7
    return result, pos

# Check if bytes are printable UTF-8
def is_printable_utf8(b):
    try:
        s = b.decode('utf-8')
        printable = sum(1 for c in s if c.isprintable() or c in '\n\r\t')
        return len(s) > 0 and (printable / len(s)) > 0.85
    except:
        return False

# Recursive Protobuf decoder without schema
def parse_protobuf(data, pos=0, end=None):
    if end is None:
        end = len(data)
    
    obj = {}
    while pos < end:
        try:
            tag, pos = read_varint(data, pos)
        except IndexError:
            break
        
        field_num = tag >> 3
        wire_type = tag & 0x07
        
        if wire_type == 0:  # Varint
            val, pos = read_varint(data, pos)
            obj[field_num] = val
        elif wire_type == 1:  # 64-bit
            if pos + 8 > end:
                break
            val = data[pos:pos+8]
            pos += 8
            obj[field_num] = f"0x{val.hex()}"
        elif wire_type == 2:  # Length-delimited
            length, pos = read_varint(data, pos)
            if pos + length > end:
                break
            subdata = data[pos:pos+length]
            pos += length
            
            try:
                sub_parsed = parse_protobuf(subdata, 0, len(subdata))
                if sub_parsed and len(sub_parsed) > 0:
                    obj[field_num] = sub_parsed
                    continue
            except:
                pass
                
            if is_printable_utf8(subdata):
                obj[field_num] = subdata.decode('utf-8')
            else:
                obj[field_num] = f"<BYTES: size {len(subdata)}>"
        elif wire_type == 5:  # 32-bit
            if pos + 4 > end:
                break
            val = data[pos:pos+4]
            pos += 4
            obj[field_num] = f"0x{val.hex()}"
        else:
            break
            
    return obj

# Extract step info from protobuf dict
def extract_step_info(idx, payload, step_type):
    if not payload:
        return None
    
    try:
        parsed = parse_protobuf(payload)
    except Exception as e:
        return {
            "step_index": idx,
            "step_type": step_type,
            "type": "error",
            "error": f"Failed to parse Protobuf: {e}"
        }
    
    info = {
        "step_index": idx,
        "step_type": step_type,
        "type": "unknown",
        "thought": None,
        "tool_call": None,
        "tool_output": None,
        "user_input": None,
        "response": None
    }
    
    if idx == 0:
        info["type"] = "user_input"
        all_strs = []
        def get_strs(o):
            if isinstance(o, dict):
                for k, v in o.items():
                    get_strs(v)
            elif isinstance(o, str) and len(o) > 5 and not o.startswith("<BYTES:"):
                all_strs.append(o)
        get_strs(parsed)
        # Sort out strings that look like user prompt
        for s in all_strs:
            if any(kw in s.lower() for kw in ["плагин", "контекст", "narve", "assistant", "chat"]):
                info["user_input"] = s
                break
        if not info["user_input"] and all_strs:
            info["user_input"] = all_strs[0]
        return info

    tool_calls = []
    thoughts = []
    
    def scan(o):
        if not isinstance(o, dict):
            return
        
        for k, v in o.items():
            if k == 47:
                if isinstance(v, dict):
                    server = v.get(1, "")
                    tool = ""
                    args = ""
                    if isinstance(v.get(2), dict):
                        tool = v[2].get(2, "")
                        args = v[2].get(3, "")
                    elif isinstance(v.get(2), str):
                        tool = v[2]
                        args = v.get(3, "")
                    tool_calls.append({
                        "name": f"{server}/{tool}" if server else tool,
                        "arguments": args or ""
                    })
            if k == 4:
                if isinstance(v, dict) and 1 in v and 2 in v:
                    tool_calls.append({
                        "id": v.get(1),
                        "name": v.get(2),
                        "arguments": v.get(3) or ""
                    })
            
            if isinstance(v, str) and not v.startswith("<BYTES:"):
                # Clean up and extract thoughts
                if any(ind in v for ind in ["Начало новой сессии", "Considering Contextual", "Я должен", "Я хочу"]):
                    try:
                        args_js = json.loads(v)
                        if "thought" in args_js:
                            thoughts.append(args_js["thought"])
                    except:
                        thoughts.append(v)
                elif len(v) > 150 and any(kw in v.lower() for kw in ["вызов", "план", "код", "поиск", "мысль", "thinking"]):
                    thoughts.append(v)
            scan(v)
            
    scan(parsed)
    
    if thoughts:
        info["thought"] = "\n\n".join(set(thoughts))
    if tool_calls:
        info["type"] = "tool_call"
        info["tool_call"] = tool_calls[0]
    
    # Extract outputs & final agent response
    all_long_strs = []
    def get_long_strs(o):
        if isinstance(o, dict):
            for k, v in o.items():
                get_long_strs(v)
        elif isinstance(o, str) and len(o) > 20 and not o.startswith("<BYTES:"):
            all_long_strs.append(o)
            
    get_long_strs(parsed)
    
    outputs = []
    for s in all_long_strs:
        is_thought = any(s in t for t in thoughts)
        is_tool = any(s in (tc.get("arguments") or "") or s == tc.get("name", "") for tc in tool_calls)
        if not is_thought and not is_tool:
            # Check for command outputs or file listings
            if any(p in s for p in ["Tables:", "FullName", "Exists:", "Row 1:", "Directory of", "Mode   LastWriteTime"]):
                outputs.append(s)
            elif len(s) > 100 and not s.startswith("{") and not s.startswith("[") and not s.startswith("file:///"):
                outputs.append(s)
                
    if outputs:
        if tool_calls:
            info["type"] = "tool_call"
            info["tool_output"] = "\n\n".join(outputs)
        else:
            # If no tool calls, it might be the final response to the user
            # Usually step_type = 15 or contains rich markdown text in Russian
            # (since our agent responses are in Russian)
            if any(c in outputs[0] for c in "абвгдеёжзийклмнопрстуфхцчшщъыьэюяАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ"):
                info["type"] = "response"
                info["response"] = "\n\n".join(outputs)
            else:
                info["type"] = "tool_output"
                info["tool_output"] = "\n\n".join(outputs)
    
    # Fallback response detection: if there is no tool call and a long text
    if info["type"] == "unknown" and not tool_calls:
        for s in all_long_strs:
            if len(s) > 150 and any(c in s for c in "абвгдеёжзийклмнопрстуфхцчшщъыьэюя"):
                info["type"] = "response"
                info["response"] = s
                break

    return info

# Get conversations directory depending on OS
def get_conversations_dir():
    home = os.path.expanduser("~")
    return os.path.join(home, ".gemini", "antigravity-ide", "conversations")

# HTTP Server request handler
class MonitorHTTPHandler(BaseHTTPRequestHandler):
    def end_headers(self):
        # Allow CORS
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'X-Requested-With, Content-Type')
        super().end_headers()
        
    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        url_parsed = urllib.parse.urlparse(self.path)
        path = url_parsed.path
        
        # API: Get list of conversations
        if path == "/api/conversations":
            conv_dir = get_conversations_dir()
            if not os.path.exists(conv_dir):
                self.send_response(404)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "Conversations folder not found"}).encode('utf-8'))
                return
                
            conversations = []
            for file in os.listdir(conv_dir):
                if file.endswith(".db"):
                    file_path = os.path.join(conv_dir, file)
                    stat = os.stat(file_path)
                    conv_id = file[:-3]
                    conversations.append({
                        "id": conv_id,
                        "updated": stat.st_mtime,
                        "size": stat.st_size
                    })
            
            # Sort conversations: newest first
            conversations.sort(key=lambda x: x["updated"], reverse=True)
            
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(json.dumps(conversations).encode('utf-8'))
            return
            
        # API: Get details of a single conversation
        elif path.startswith("/api/conversations/"):
            conv_id = path[len("/api/conversations/"):]
            conv_dir = get_conversations_dir()
            db_path = os.path.join(conv_dir, f"{conv_id}.db")
            
            if not os.path.exists(db_path):
                self.send_response(404)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": f"Conversation {conv_id} not found"}).encode('utf-8'))
                return
                
            try:
                # Open read-only and copy database connection to avoid lock issues
                conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
                cursor = conn.cursor()
                cursor.execute("SELECT idx, step_payload, step_type FROM steps ORDER BY idx;")
                steps_data = cursor.fetchall()
                conn.close()
                
                steps = []
                for idx, payload, step_type in steps_data:
                    info = extract_step_info(idx, payload, step_type)
                    if info:
                        # Skip completely empty/unknown steps to keep log clean
                        if info["type"] == "unknown" and not info["thought"] and not info["tool_call"] and not info["tool_output"]:
                            continue
                        steps.append(info)
                        
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(json.dumps({"id": conv_id, "steps": steps}, ensure_ascii=False).encode('utf-8'))
                return
            except Exception as e:
                self.send_response(500)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(json.dumps({"error": str(e)}).encode('utf-8'))
                return
                
        # Serve frontend static assets
        else:
            # Default to index.html
            filename = "index.html" if path in ["", "/"] else path.lstrip("/")
            
            # Prevent path traversal
            filename = os.path.basename(filename)
            file_path = os.path.join(os.path.dirname(__file__), filename)
            
            if os.path.exists(file_path) and os.path.isfile(file_path):
                self.send_response(200)
                if filename.endswith(".html"):
                    self.send_header("Content-Type", "text/html; charset=utf-8")
                elif filename.endswith(".css"):
                    self.send_header("Content-Type", "text/css; charset=utf-8")
                elif filename.endswith(".js"):
                    self.send_header("Content-Type", "application/javascript; charset=utf-8")
                elif filename.endswith(".png"):
                    self.send_header("Content-Type", "image/png")
                else:
                    self.send_header("Content-Type", "application/octet-stream")
                self.end_headers()
                with open(file_path, 'rb') as f:
                    self.wfile.write(f.read())
            else:
                self.send_response(404)
                self.send_header("Content-Type", "text/plain")
                self.end_headers()
                self.wfile.write(b"Not Found")

def run_server():
    server_address = ('', PORT)
    httpd = HTTPServer(server_address, MonitorHTTPHandler)
    print(f"==========================================================")
    print(f" Antigravity Context Monitor is running!")
    print(f" Open http://localhost:{PORT} in your browser to start.")
    print(f"==========================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping server...")
        httpd.server_close()

if __name__ == "__main__":
    run_server()
