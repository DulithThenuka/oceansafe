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
            return response.status, None if response.status == 204 else json.load(response)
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
assert viewer_id["fleetManager"] and not viewer_id["canRegister"]
manager_path = "/api/v1/manager/overview"
assert call(client(), manager_path)[0] == 401
status, summary = call(viewer, manager_path)
assert status == 200 and set(summary) == {"vessels", "incidents", "activeVoyages"}
assert isinstance(summary["activeVoyages"], list)
assert call(viewer, manager_path, {}, viewer_id)[0] == 403
officer, officer_id = login("officer")
assert call(officer, manager_path)[0] == 403
status, harbors = call(officer, FLEET + "harbors")
assert status == 200
sample = dict(vesselName="Portfolio test vessel", registrationNumber="TEST-" + uuid4().hex[:12],
              vesselType="RESEARCH", homeHarborId=harbors["data"][0]["id"])
assert call(viewer, FLEET + "vessels")[0] == 403
assert call(viewer, FLEET + "vessels", sample, viewer_id)[0] == 403
assert officer_id["canRegister"]
assert call(viewer, "/api/v1/gis/zones")[0] == 403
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

captain, captain_id = login("captain")
crew, crew_id = login("crew")
assert captain_id["canManageVoyage"] and not officer_id["canManageVoyage"]
def assigned(browser):
    status, result = call(browser, FLEET + "vessels")
    assert status == 200 and len(result["data"]) == 1
    return FLEET + "vessels/" + result["data"][0]["id"]
own, other = assigned(captain), assigned(crew)
assert own != other
from datetime import datetime, timezone
entry = dict(id=str(uuid4()), observedAt=datetime.now(timezone.utc).isoformat(), latitude=6.01,
             longitude=80.01, peopleOnBoard=7, foodPortions=36,
             medicalStores="Bandages: 6", logEntry="Training role check.")
member = dict(id=str(uuid4()), fullName="Pilot Crew Member", department="Engineering", duty="Engineer")
for route, payload in [("/checkins",entry),("/crew",member)]:
    assert call(captain, other + route)[0] == 403
    assert call(crew, own + route)[0] == 403
    assert call(crew, other + route)[0] == 200
    assert call(captain, other + route, payload, captain_id)[0] == 403
    assert call(crew, other + route, payload, crew_id)[0] == 403
    for browser, identity in [(officer,officer_id),(viewer,viewer_id)]:
        assert call(browser, own + route, payload, identity)[0] == 403
    assert call(captain, own + route, payload, captain_id)[0] == 204
    assert call(officer, own + route)[0] == 200
assert call(captain, own + "/checkins", entry, captain_id)[0] == 204
assert call(captain, own + "/checkins", dict(entry,foodPortions=37), captain_id)[0] == 409
receipts = [row for row in call(captain, own + "/checkins")[1]["data"] if row["entry"]["id"] == entry["id"]]
assert len(receipts) == 1 and receipts[0]["entry"]["foodPortions"] == entry["foodPortions"]
assert call(captain, own + "/checkins", dict(entry,latitude=95), captain_id)[0] == 400
assert call(captain, own + "/crew", member, captain_id)[0] == 204
signoff="/crew/" + member["id"] + "/sign-off"
assert call(officer, own + signoff, {}, officer_id)[0] == 403
assert call(captain, other + signoff, {}, captain_id)[0] == 403
assert call(captain, own + signoff, {}, captain_id)[0] == 204
assert next(r for r in call(officer,own+"/crew")[1]["data"] if r["id"]==member["id"])["signed_off_at"]
history=call(officer,own+"/checkins")[1]["data"]
assert next(r for r in history if r["entry"]["id"]==entry["id"])["recordedBy"]=="captain"
assert call(client(),FLEET+"positions")[0]==401
for path in [own+"/crew", own+"/checkins", own+"/voyages", FLEET+"positions", "/api/v1/hazards",
             "/api/v1/hazards/"+str(uuid4())+"/messages", own+"/voyages/"+str(uuid4())+"/assistance"]:
    assert call(viewer, path)[0] == 403
print("Passed captain writes, vessel isolation, read-only access and shore visibility.")

hazards = "/api/v1/hazards"
report = dict(id=str(uuid4()), observedAt=datetime.now(timezone.utc).isoformat(),
              latitude=6.01, longitude=80.01, details="Captain training observation.")
for browser, identity in [(viewer, viewer_id), (officer, officer_id)]:
    assert call(browser, hazards, report, identity)[0] == 403
assert call(captain, hazards, report, captain_id)[0] == 204
assert call(captain, hazards, report, captain_id)[0] == 204
vessel_name = call(captain, FLEET + "vessels")[1]["data"][0]["vesselName"]
for browser in (captain, officer):
    matches = [row for row in call(browser, hazards)[1] if row["id"] == report["id"]]
    assert len(matches) == 1 and matches[0]["source"] == vessel_name
    assert matches[0]["decision"] is None
assert all(row["id"] != report["id"] for row in call(crew, hazards)[1])
print("Passed captain hazard submission, retry, shore visibility and vessel isolation.")
