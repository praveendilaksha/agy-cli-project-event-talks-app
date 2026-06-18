from flask import Flask, render_template, jsonify, request
import urllib.request
import xml.etree.ElementTree as ET
import re
import html
from datetime import datetime

app = Flask(__name__)

# Basic in-memory cache
cache = {
    "data": None,
    "last_fetched": None
}

def clean_html_content(content_html):
    """
    Cleans the HTML content returned from the feed to ensure it's safe and well-formatted.
    """
    # Replace carriage returns and format code snippets slightly
    content_html = content_html.replace('\r\n', '\n').replace('\n', ' ')
    content_html = re.sub(r'\s+', ' ', content_html)
    return content_html.strip()

def parse_bigquery_release_notes():
    url = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
    req = urllib.request.Request(
        url, 
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AntigravityFeedReader/1.0'}
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        xml_data = response.read()
    
    root = ET.fromstring(xml_data)
    namespace = "http://www.w3.org/2005/Atom"
    entry_tag = f"{{{namespace}}}entry"
    title_tag = f"{{{namespace}}}title"
    updated_tag = f"{{{namespace}}}updated"
    content_tag = f"{{{namespace}}}content"
    
    items = []
    
    for entry in root.findall(entry_tag):
        date_str = entry.find(title_tag).text
        updated_str = entry.find(updated_tag).text
        content_elem = entry.find(content_tag)
        content_html = content_elem.text if content_elem is not None else ""
        
        # Split content_html by <h3> tags
        parts = re.split(r'<h3>(.*?)</h3>', content_html)
        if len(parts) < 3:
            items.append({
                "date": date_str,
                "updated": updated_str,
                "type": "Update",
                "content": clean_html_content(content_html)
            })
        else:
            for idx in range(1, len(parts), 2):
                item_type = parts[idx].strip()
                item_content = parts[idx+1].strip() if idx+1 < len(parts) else ""
                items.append({
                    "date": date_str,
                    "updated": updated_str,
                    "type": item_type,
                    "content": clean_html_content(item_content)
                })
                
    return items

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    force_refresh = request.args.get('refresh', 'false').lower() == 'true'
    
    # Use cached data if available and less than 10 minutes old, unless force_refresh is requested
    now = datetime.now()
    if not force_refresh and cache["data"] and cache["last_fetched"]:
        elapsed = (now - cache["last_fetched"]).total_seconds()
        if elapsed < 600:  # 10 minutes
            return jsonify({
                "source": "cache",
                "last_fetched": cache["last_fetched"].strftime("%Y-%m-%d %H:%M:%S"),
                "notes": cache["data"]
            })
            
    try:
        notes = parse_bigquery_release_notes()
        cache["data"] = notes
        cache["last_fetched"] = now
        return jsonify({
            "source": "live",
            "last_fetched": now.strftime("%Y-%m-%d %H:%M:%S"),
            "notes": notes
        })
    except Exception as e:
        # Fall back to cache if live fetch fails
        if cache["data"]:
            return jsonify({
                "source": "fallback_cache",
                "last_fetched": cache["last_fetched"].strftime("%Y-%m-%d %H:%M:%S"),
                "notes": cache["data"],
                "error": str(e)
            })
        return jsonify({
            "error": "Failed to fetch release notes: " + str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=5000)
