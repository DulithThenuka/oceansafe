"""Run against the local demo. Creates one sample vessel per successful run."""
import json
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from uuid import uuid4

BASE = "http://localhost:8080/api/v1/maritime/"
def call(path, payload=None):
    request = Request(BASE + path, data=json.dumps(payload).encode() if payload else None,
                      headers={"Content-Type": "application/json"})
    try:
        with urlopen(request, timeout=10) as response:
            return response.status, json.load(response)["data"]
    except HTTPError as error:
        return error.code, None

status, harbors = call("harbors")
assert status == 200 and harbors
vessel = dict(vesselName="Portfolio test vessel", registrationNumber="TEST-" + uuid4().hex[:12],
              vesselType="RESEARCH", homeHarborId=harbors[0]["id"])
status, saved = call("vessels", vessel)
assert status == 201 and saved["vesselName"] == vessel["vesselName"]
assert call("vessels", dict(vessel, registrationNumber=vessel["registrationNumber"].lower()))[0] == 409
assert call("vessels", dict(vessel, vesselName=" "))[0] == 400
status, fleet = call("vessels")
assert status == 200 and sum(row["id"] == saved["id"] for row in fleet) == 1
print("Passed: create, case-insensitive duplicate, validation, persisted list.")
