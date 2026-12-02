"""Local acceptance check. A successful run creates one fictional vessel."""
from getpass import getpass
from html.parser import HTMLParser
from http.cookiejar import CookieJar
import json
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import build_opener, HTTPCookieProcessor, Request
from uuid import uuid4

BASE = "http://localhost:8080"
FLEET = "/api/v1/maritime/"
class LoginPage(HTMLParser):
    token = ""
    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "input" and fields.get("name") == "_csrf":
            self.token = fields["value"]

def client():
    return build_opener(HTTPCookieProcessor(CookieJar()))

def call(browser, path, body=None, identity=None):
    headers = {"Accept": "application/geo+json" if path == "/api/v1/gis/zones" else "application/json", "Content-Type": "application/json"}
    if identity:
        headers[identity["csrfHeader"]] = identity["csrfToken"]
    data = json.dumps(body).encode() if body is not None else None
    try:
        with browser.open(Request(BASE + path, data=data, headers=headers), timeout=15) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        return error.code, None

def login(username):
    browser = client()
    page = LoginPage()
    with browser.open(BASE + "/login", timeout=15) as response:
        page.feed(response.read().decode())
    assert page.token, "Missing sign-in token"
    fields = {"username": username, "password": getpass(username + " password: "), "_csrf": page.token}
    with browser.open(BASE + "/login", urlencode(fields).encode(), timeout=15) as response:
        assert "/login?error" not in response.url, "Sign-in failed"
    status, identity = call(browser, "/api/v1/session")
    assert status == 200 and identity["username"] == username
    return browser, identity

def check_map(browser):
    status, collection = call(browser, "/api/v1/gis/zones")
    assert status == 200 and collection["type"] == "FeatureCollection"
    zone = next(z for z in collection["features"] if z["properties"]["name"] == "Galle offshore training zone")
    ring = zone["geometry"]["coordinates"][0]
    assert zone["geometry"]["type"] == "Polygon" and len(ring) >= 4 and ring[0] == ring[-1]
    assert all(79 < lon < 82 and 5 < lat < 7 for lon, lat in ring)

assert call(client(), "/api/v1/gis/zones")[0] == 401
assert call(client(), FLEET + "vessels")[0] == 401
viewer, viewer_id = login("viewer")
assert not viewer_id["canRegister"]
status, harbors = call(viewer, FLEET + "harbors")
assert status == 200
sample = dict(vesselName="Portfolio test vessel", registrationNumber="TEST-" + uuid4().hex[:12],
              vesselType="RESEARCH", homeHarborId=harbors["data"][0]["id"])
assert call(viewer, FLEET + "vessels")[0] == 200
assert call(viewer, FLEET + "vessels", sample, viewer_id)[0] == 403
officer, officer_id = login("officer")
assert officer_id["canRegister"]
check_map(viewer)
check_map(officer)
assert call(officer, FLEET + "vessels", sample)[0] == 403
status, saved = call(officer, FLEET + "vessels", sample, officer_id)
assert status == 201
duplicate = dict(sample, registrationNumber=sample["registrationNumber"].lower())
assert call(officer, FLEET + "vessels", duplicate, officer_id)[0] == 409
assert call(officer, FLEET + "vessels", dict(sample, vesselName=" "), officer_id)[0] == 400
status, fleet = call(officer, FLEET + "vessels")
assert status == 200 and sum(v["id"] == saved["data"]["id"] for v in fleet["data"]) == 1
print("Passed: session, permissions, CSRF, create, duplicate, validation persisted list and marine map access.")
