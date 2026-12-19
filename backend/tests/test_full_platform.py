from __future__ import annotations

import io
import json
from urllib.parse import parse_qs, urlparse

from PIL import Image

from tests.conftest import make_headers, register_user


def _make_png_bytes(color: tuple[int, int, int] = (34, 125, 255), size: tuple[int, int] = (64, 64)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def _make_jpeg_bytes(color: tuple[int, int, int] = (247, 254, 83), size: tuple[int, int] = (64, 64)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="JPEG")
    return buf.getvalue()


def test_health_and_unauthenticated_protection(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert "Prima che diventi un ricordo" in r.json()["philosophy"]

    # Private endpoints reject unauthenticated visitors
    assert client.get("/api/v1/opinions/mine").status_code == 401
    assert client.get("/api/v1/opinions/feed").status_code == 401
    assert client.get("/api/v1/stories/mine").status_code == 401
    assert client.get("/api/v1/pages/mine").status_code == 401
    assert client.get("/api/v1/notifications").status_code == 401
    assert client.get("/api/v1/users/search?q=a").status_code == 401


def test_registration_unique_usernames_and_password_reset(client):
    # Availability check
    chk = client.get("/api/v1/auth/check-username?username=alice_wonder")
    assert chk.status_code == 200
    assert chk.json()["available"] is True

    bad_chk = client.get("/api/v1/auth/check-username?username=admin")
    assert bad_chk.json()["available"] is False

    alice = register_user(client, email="alice@example.com", username="alice_wonder", display_name="Alice W")
    bob = register_user(client, email="bob@example.com", username="bob_notes", display_name="Bob N")
    carol = register_user(client, email="carol@example.com", username="carol_lens", display_name="Carol L")

    assert alice["user"]["username"] == "alice_wonder"
    assert bob["user"]["username"] == "bob_notes"
    assert carol["user"]["username"] == "carol_lens"

    # Case-insensitive duplicate username rejected at DB/API level
    dup_u = client.post(
        "/api/v1/auth/register",
        json={
            "email": "alice2@example.com",
            "username": "ALICE_WONDER",
            "display_name": "Impostor",
            "password": "AnotherStrongPassword1!",
        },
    )
    assert dup_u.status_code == 409

    # Duplicate email rejected
    dup_e = client.post(
        "/api/v1/auth/register",
        json={
            "email": "ALICE@example.com",
            "username": "alice_two",
            "display_name": "Alice Two",
            "password": "AnotherStrongPassword1!",
        },
    )
    assert dup_e.status_code == 409

    # Password reset flow
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "bob@example.com"})
    assert fp.status_code == 200
    reset_link = fp.json()["dev_reset_link"]
    assert reset_link is not None
    reset_token = parse_qs(urlparse(reset_link).query)["token"][0]

    rp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "NewBobPassword99!"},
    )
    assert rp.status_code == 200

    # Single-use reset token rejected on reuse
    rp2 = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "new_password": "ThirdPassword99!"},
    )
    assert rp2.status_code == 400

    # Old password fails, new password succeeds
    assert (
        client.post("/api/v1/auth/login", json={"email": "bob@example.com", "password": "StrongPass123!"}).status_code
        == 401
    )
    ok_login = client.post("/api/v1/auth/login", json={"email": "bob@example.com", "password": "NewBobPassword99!"})
    assert ok_login.status_code == 200

    # No user enumeration on forgot-password
    fp_missing = client.post("/api/v1/auth/forgot-password", json={"email": "nobody@example.com"})
    assert fp_missing.status_code == 200
    assert fp_missing.json()["dev_reset_link"] is None


def test_opinions_anonymity_friends_and_idor(client):
    alice = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "StrongPass123!"}).json()
    bob = client.post("/api/v1/auth/login", json={"email": "bob@example.com", "password": "NewBobPassword99!"}).json()
    carol = client.post("/api/v1/auth/login", json={"email": "carol@example.com", "password": "StrongPass123!"}).json()

    ah = make_headers(alice["access_token"])
    bh = make_headers(bob["access_token"])
    ch = make_headers(carol["access_token"])

    # Alice creates a draft opinion — private by default
    draft_resp = client.post(
        "/api/v1/opinions",
        headers=ah,
        json={"title": "Unpopular coffee take", "content": "Warm milk in cold brew is chaos."},
    )
    assert draft_resp.status_code == 201
    op_id = draft_resp.json()["id"]
    assert draft_resp.json()["status"] == "draft"
    assert draft_resp.json()["visibility"] == "private"

    # Bob cannot see or edit Alice's private draft
    assert client.get(f"/api/v1/opinions/{op_id}", headers=bh).status_code == 404
    assert client.patch(f"/api/v1/opinions/{op_id}", headers=bh, json={"title": "Hacked"}).status_code == 404
    assert client.delete(f"/api/v1/opinions/{op_id}", headers=bh).status_code == 404
    assert client.post(f"/api/v1/opinions/{op_id}/publish", headers=bh).status_code == 404
    assert all(i["id"] != op_id for i in client.get("/api/v1/opinions/feed", headers=bh).json()["items"])

    # Alice explicitly publishes
    pub = client.post(f"/api/v1/opinions/{op_id}/publish", headers=ah)
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"

    # NON-FRIEND Bob MUST see Anonymous with ZERO identity leaks in raw JSON
    bob_feed = client.get("/api/v1/opinions/feed", headers=bh).json()
    bob_item = next(i for i in bob_feed["items"] if i["id"] == op_id)
    assert bob_item["author_display"] == "Anonymous"
    assert bob_item["author_status"] == "anonymous"
    assert bob_item["author_username"] is None
    assert bob_item["author_display_name"] is None
    assert bob_item["author_avatar_url"] is None
    assert "author_id" not in bob_item
    raw_bob_json = json.dumps(bob_item)
    assert "alice_wonder" not in raw_bob_json
    assert alice["user"]["id"] not in raw_bob_json
    assert "Alice W" not in raw_bob_json

    # Anti-oracle search: searching by author username does NOT reveal Alice's anonymous post
    oracle = client.get("/api/v1/opinions/feed?q=alice_wonder", headers=bh).json()
    assert all(i["id"] != op_id for i in oracle["items"])

    # Bob reacts — aggregate counts only, no reactor list leaked
    rx = client.post(f"/api/v1/opinions/{op_id}/reactions", headers=bh, json={"reaction": "resonate"})
    assert rx.status_code == 200
    assert rx.json()["counts"]["resonate"] == 1
    assert "resonate" in rx.json()["my_reactions"]

    # Owner Alice sees herself
    alice_item = client.get(f"/api/v1/opinions/{op_id}", headers=ah).json()
    assert alice_item["is_owner"] is True
    assert alice_item["author_status"] == "you"
    assert alice_item["author_username"] == "alice_wonder"

    # Friend request flow: Bob sends request to Alice -> Alice accepts
    fr = client.post("/api/v1/friends/requests", headers=bh, json={"username": "alice_wonder"})
    assert fr.status_code == 201
    req_id = fr.json()["id"]

    # Notification delivered to Alice
    notifs = client.get("/api/v1/notifications", headers=ah).json()
    assert notifs["unread_count"] >= 1
    assert any(n["notification_type"] == "friend_request" for n in notifs["items"])

    # Bob cannot accept his own sent request
    assert client.post(f"/api/v1/friends/requests/{req_id}/accept", headers=bh).status_code == 403

    # Alice accepts
    assert client.post(f"/api/v1/friends/requests/{req_id}/accept", headers=ah).status_code == 200

    # NOW accepted friend Bob sees @alice_wonder, while non-friend Carol STILL sees Anonymous!
    bob_item_after = client.get(f"/api/v1/opinions/{op_id}", headers=bh).json()
    assert bob_item_after["author_status"] == "friend"
    assert bob_item_after["author_username"] == "alice_wonder"
    assert bob_item_after["author_display"] == "@alice_wonder"

    carol_item = client.get(f"/api/v1/opinions/{op_id}", headers=ch).json()
    assert carol_item["author_status"] == "anonymous"
    assert carol_item["author_display"] == "Anonymous"
    assert carol_item["author_username"] is None
    assert "alice_wonder" not in json.dumps(carol_item)

    # Remove friend -> Bob immediately goes back to Anonymous!
    assert client.delete(f"/api/v1/friends/{alice['user']['id']}", headers=bh).status_code == 200
    bob_item_unfriended = client.get(f"/api/v1/opinions/{op_id}", headers=bh).json()
    assert bob_item_unfriended["author_status"] == "anonymous"
    assert bob_item_unfriended["author_username"] is None

    # Weekly thought follows exact same anonymity boundary
    wt = client.post(
        "/api/v1/weekly-thoughts",
        headers=ah,
        json={"title": "Week 51 note", "content": "Slowing down feels radical."},
    ).json()
    assert wt["status"] == "draft"
    assert client.get(f"/api/v1/weekly-thoughts/{wt['id']}", headers=ch).status_code == 404
    client.post(f"/api/v1/weekly-thoughts/{wt['id']}/publish", headers=ah)
    wt_carol = client.get(f"/api/v1/weekly-thoughts/{wt['id']}", headers=ch).json()
    assert wt_carol["author_display"] == "Anonymous"
    assert "alice_wonder" not in json.dumps(wt_carol)


def test_stories_chapters_sharing_and_revocation(client):
    alice = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "StrongPass123!"}).json()
    carol = client.post("/api/v1/auth/login", json={"email": "carol@example.com", "password": "StrongPass123!"}).json()
    bob = client.post("/api/v1/auth/login", json={"email": "bob@example.com", "password": "NewBobPassword99!"}).json()
    ah, ch, bh = make_headers(alice["access_token"]), make_headers(carol["access_token"]), make_headers(bob["access_token"])

    # Create parent story (private draft)
    s = client.post(
        "/api/v1/stories",
        headers=ah,
        json={"title": "The Days That Made Me", "description": "Chapters from college."},
    ).json()
    story_id = s["id"]
    assert s["status"] == "draft"
    assert s["visibility"] == "private"

    # Add 3 chapters under SAME story_id — saving chapters must NOT publish parent story
    c1 = client.post(f"/api/v1/stories/{story_id}/chapters", headers=ah, json={"title": "Chapter 1: The Beginning", "content": "Day one."}).json()
    c2 = client.post(f"/api/v1/stories/{story_id}/chapters", headers=ah, json={"title": "Chapter 2: Unexpected People", "content": "Met great friends."}).json()
    c3 = client.post(f"/api/v1/stories/{story_id}/chapters", headers=ah, json={"title": "Chapter 3: Everything Changed", "content": "Plot twist."}).json()
    assert c1["story_id"] == story_id
    assert [c1["chapter_order"], c2["chapter_order"], c3["chapter_order"]] == [0, 1, 2]

    # Story still draft!
    story_check = client.get(f"/api/v1/stories/{story_id}", headers=ah).json()
    assert story_check["status"] == "draft"

    # Reorder chapters atomically: [c3, c1, c2]
    reordered = client.put(
        f"/api/v1/stories/{story_id}/chapters/reorder",
        headers=ah,
        json={"chapter_ids": [c3["id"], c1["id"], c2["id"]]},
    )
    assert reordered.status_code == 200
    assert [ch_row["id"] for ch_row in reordered.json()] == [c3["id"], c1["id"], c2["id"]]

    # Invalid reorder rejected
    bad_reorder = client.put(
        f"/api/v1/stories/{story_id}/chapters/reorder",
        headers=ah,
        json={"chapter_ids": [c1["id"], c2["id"]]},
    )
    assert bad_reorder.status_code == 400

    # Non-owner cannot read private story or add chapters
    assert client.get(f"/api/v1/stories/{story_id}", headers=ch).status_code == 404
    assert client.post(f"/api/v1/stories/{story_id}/chapters", headers=ch, json={"title": "X", "content": "Y"}).status_code == 404

    # Direct sharing works independently of friendship (Alice & Carol are NOT friends!)
    share = client.post(
        "/api/v1/sharing",
        headers=ah,
        json={"content_type": "story", "content_id": story_id, "recipient_username": "carol_lens"},
    )
    assert share.status_code == 201
    share_id = share.json()["share_id"]

    # Carol gets notification & can read the private shared story + ordered chapters
    carol_notifs = client.get("/api/v1/notifications", headers=ch).json()
    assert any(n["notification_type"] == "story_shared" and n["related_content_id"] == story_id for n in carol_notifs["items"])

    carol_story = client.get(f"/api/v1/stories/{story_id}", headers=ch)
    assert carol_story.status_code == 200
    assert [c["id"] for c in carol_story.json()["chapters"]] == [c3["id"], c1["id"], c2["id"]]

    # Bob still CANNOT access the story!
    assert client.get(f"/api/v1/stories/{story_id}", headers=bh).status_code == 404

    # Revoke Carol's access -> Carol IMMEDIATELY loses access!
    assert client.delete(f"/api/v1/sharing/{share_id}", headers=ah).status_code == 200
    assert client.get(f"/api/v1/stories/{story_id}", headers=ch).status_code == 404

    # Explicit publish makes story public
    pub = client.post(
        f"/api/v1/stories/{story_id}/publish",
        headers=ah,
        json={"title": "The Days That Made Me (Edition 1)", "description": "Revised.", "visibility": "public"},
    )
    assert pub.status_code == 200
    assert pub.json()["status"] == "published"
    assert client.get(f"/api/v1/stories/{story_id}", headers=bh).status_code == 200

    # Unpublish hides it again
    assert client.post(f"/api/v1/stories/{story_id}/unpublish", headers=ah).status_code == 200
    assert client.get(f"/api/v1/stories/{story_id}", headers=bh).status_code == 404


def test_pages_real_image_uploads_security_and_revocation(client):
    alice = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "StrongPass123!"}).json()
    carol = client.post("/api/v1/auth/login", json={"email": "carol@example.com", "password": "StrongPass123!"}).json()
    ah, ch = make_headers(alice["access_token"]), make_headers(carol["access_token"])

    # Create memory page
    page = client.post(
        "/api/v1/pages",
        headers=ah,
        json={
            "title": "College Sunset",
            "description": "Golden hour on the rooftop.",
            "memory_date": "2026-09-14",
            "tags": ["College", "#Sunset", "sunset"],
        },
    ).json()
    page_id = page["id"]
    assert page["tags"] == ["college", "sunset"]
    assert page["status"] == "draft"

    # Spoofed non-image rejected by magic-byte check
    bad_up = client.post(
        f"/api/v1/pages/{page_id}/images",
        headers=ah,
        files=[("files", ("fake.png", b"not actually a png file!", "image/png"))],
    )
    assert bad_up.status_code == 400

    # Upload 2 real images (PNG + JPEG)
    png_bytes = _make_png_bytes()
    jpg_bytes = _make_jpeg_bytes()
    up = client.post(
        f"/api/v1/pages/{page_id}/images",
        headers=ah,
        files=[
            ("files", ("sky.png", png_bytes, "image/png")),
            ("files", ("gold.jpg", jpg_bytes, "image/jpeg")),
        ],
    )
    assert up.status_code == 201
    imgs = up.json()
    assert len(imgs) == 2

    # Owner can fetch real image bytes with nosniff header
    img_res = client.get(imgs[0]["url"])
    assert img_res.status_code == 200
    assert img_res.headers["content-type"] == "image/png"
    assert img_res.headers["x-content-type-options"] == "nosniff"
    assert img_res.content == png_bytes

    # Update caption & reorder
    cap = client.patch(
        f"/api/v1/pages/{page_id}/images/{imgs[0]['id']}",
        headers=ah,
        json={"caption": "After the last lecture"},
    )
    assert cap.status_code == 200
    assert cap.json()["caption"] == "After the last lecture"

    re = client.put(
        f"/api/v1/pages/{page_id}/images/reorder",
        headers=ah,
        json={"image_ids": [imgs[1]["id"], imgs[0]["id"]]},
    )
    assert re.status_code == 200
    assert [i["id"] for i in re.json()] == [imgs[1]["id"], imgs[0]["id"]]

    # Share page with Carol -> Carol gets signed URL that works
    sh = client.post(
        "/api/v1/sharing",
        headers=ah,
        json={"content_type": "page", "content_id": page_id, "recipient_username": "carol_lens"},
    )
    assert sh.status_code == 201
    share_id = sh.json()["share_id"]

    carol_page = client.get(f"/api/v1/pages/{page_id}", headers=ch)
    assert carol_page.status_code == 200
    carol_img_url = carol_page.json()["images"][0]["url"]
    assert client.get(carol_img_url).status_code == 200

    # Revoke Carol's share -> EXACT SAME unexpired signed image URL immediately returns 404!
    assert client.delete(f"/api/v1/sharing/{share_id}", headers=ah).status_code == 200
    assert client.get(f"/api/v1/pages/{page_id}", headers=ch).status_code == 404
    assert client.get(carol_img_url).status_code == 404


def test_invite_links_and_friends_only_sharing_guard(client):
    alice = client.post("/api/v1/auth/login", json={"email": "alice@example.com", "password": "StrongPass123!"}).json()
    ah = make_headers(alice["access_token"])

    # Create invite link — public inspection never exposes private content
    inv = client.post("/api/v1/friends/invites", headers=ah, json={"note": "Come join my diary!"}).json()
    info = client.get(f"/api/v1/friends/invites/{inv['token']}").json()
    assert info["valid"] is True
    assert info["inviter_username"] == "alice_wonder"
    assert info["note"] == "Come join my diary!"
    assert "stories" not in info and "email" not in info

    # New user registers using invite token -> inviter gets notification
    register_user(
        client,
        email="dave@example.com",
        username="dave_writer",
        display_name="Dave W",
        invite_token=inv["token"],
    )
    notifs = client.get("/api/v1/notifications", headers=ah).json()
    assert any(n["notification_type"] == "invite_accepted" for n in notifs["items"])

    # Mark notification read, cross-user read blocked
    nid = notifs["items"][0]["id"]
    dave = client.post("/api/v1/auth/login", json={"email": "dave@example.com", "password": "StrongPass123!"}).json()
    assert client.post(f"/api/v1/notifications/{nid}/read", headers=make_headers(dave["access_token"])).status_code == 404
    assert client.post(f"/api/v1/notifications/{nid}/read", headers=ah).status_code == 200

    # Alice enables friends-only sharing -> sharing to non-friend Dave is blocked
    client.patch("/api/v1/auth/me", headers=ah, json={"friends_only_sharing": True})
    s = client.post("/api/v1/stories", headers=ah, json={"title": "Secret", "description": ""}).json()
    blocked = client.post(
        "/api/v1/sharing",
        headers=ah,
        json={"content_type": "story", "content_id": s["id"], "recipient_username": "dave_writer"},
    )
    assert blocked.status_code == 403
