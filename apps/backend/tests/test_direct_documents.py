"""직거래 문서 — 창업자가 대화에 올리는 입점 희망서(Proposal) · 계약 뒤 사전 안내서(Plan) (2026-11-30). 합성값만 쓴다."""
from __future__ import annotations

from app.services import direct_documents


def _doc(title: str = "입점 희망서") -> dict:
    return {"title": title, "sections": [
        {"title": "① 자리", "sub": "어느 공실인가", "rows": [{"label": "건물", "value": "합성빌딩"}, {"label": "층", "value": "2"}]},
    ]}


def _thread(env, founder_headers, listing_id) -> str:
    r = env.client.post(f"{env.base}/listings/{listing_id}/inquiries", headers=founder_headers,
                        json={"kind": "question", "body": "입점 희망서를 전해요"})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_founder_puts_proposal_and_only_the_two_parties_read_it(direct_env):
    env = direct_env
    owner, founder, stranger = (env.signup(e) for e in ("owner@example.com", "founder@example.com", "stranger@example.com"))
    iid = _thread(env, founder, env.publish(owner))
    put = env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc())
    assert put.status_code == 200, put.text
    assert put.json()["seen"] is False and put.json()["sections"][0]["rows"][0]["value"] == "합성빌딩"

    as_owner = env.client.get(f"{env.base}/inquiries/{iid}", headers=owner).json()
    assert as_owner["document_bodies"]["proposal"]["title"] == "입점 희망서"
    assert as_owner["document_bodies"]["plan"] is None
    row = env.client.get(f"{env.base}/inbox", headers=owner).json()["as_owner"][0]
    assert row["documents"]["proposal"]["seen"] is False and row["documents"]["plan"] is None
    # 제3자는 대화 자체를 못 본다
    assert env.client.get(f"{env.base}/inquiries/{iid}", headers=stranger).status_code == 404
    assert env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=stranger, json=_doc()).status_code == 404


def test_owner_cannot_put_and_marks_seen_only_for_existing_documents(direct_env):
    env = direct_env
    owner, founder = env.signup("owner@example.com"), env.signup("founder@example.com")
    iid = _thread(env, founder, env.publish(owner))
    assert env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=owner, json=_doc()).status_code == 403
    assert env.client.post(f"{env.base}/inquiries/{iid}/documents/proposal/seen", headers=owner).status_code == 404
    env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc())
    assert env.client.post(f"{env.base}/inquiries/{iid}/documents/proposal/seen", headers=founder).status_code == 403
    seen = env.client.post(f"{env.base}/inquiries/{iid}/documents/proposal/seen", headers=owner)
    assert seen.status_code == 200 and seen.json()["seen"] is True
    # 고쳐 올리면 건물주가 다시 읽는다
    again = env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc("고친 희망서"))
    assert again.json()["seen"] is False and again.json()["title"] == "고친 희망서"


def test_plan_is_only_allowed_after_contract_and_survives_the_closed_thread(direct_env):
    env = direct_env
    owner, founder = env.signup("owner@example.com"), env.signup("founder@example.com")
    iid = _thread(env, founder, env.publish(owner))
    early = env.client.put(f"{env.base}/inquiries/{iid}/documents/plan", headers=founder, json=_doc("사전 안내서"))
    assert early.status_code == 409 and "계약했다고" in early.json()["detail"]
    assert env.client.post(f"{env.base}/inquiries/{iid}/outcome", headers=founder, json={"outcome": "contracted"}).status_code == 200
    ok = env.client.put(f"{env.base}/inquiries/{iid}/documents/plan", headers=founder, json=_doc("사전 안내서"))
    assert ok.status_code == 200
    # 대화는 끝났지만(closed) 건물주는 Plan 을 읽는다
    thread = env.client.get(f"{env.base}/inquiries/{iid}", headers=owner).json()
    assert thread["status"] == "closed" and thread["document_bodies"]["plan"]["title"] == "사전 안내서"
    assert thread["outcome"] == "contracted"


def test_proposal_is_refused_after_not_contracted_and_withdraw_removes_it(direct_env):
    env = direct_env
    owner, founder = env.signup("owner@example.com"), env.signup("founder@example.com")
    iid = _thread(env, founder, env.publish(owner))
    env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc())
    assert env.client.delete(f"{env.base}/inquiries/{iid}/documents/proposal", headers=owner).status_code == 403
    assert env.client.delete(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder).status_code == 204
    assert env.client.get(f"{env.base}/inquiries/{iid}", headers=owner).json()["document_bodies"]["proposal"] is None
    env.client.post(f"{env.base}/inquiries/{iid}/outcome", headers=founder, json={"outcome": "not_contracted"})
    assert env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc()).status_code == 409


def test_shape_size_and_kind_are_checked(direct_env):
    env = direct_env
    owner, founder = env.signup("owner@example.com"), env.signup("founder@example.com")
    iid = _thread(env, founder, env.publish(owner))
    url = f"{env.base}/inquiries/{iid}/documents/proposal"
    assert env.client.put(f"{env.base}/inquiries/{iid}/documents/memo", headers=founder, json=_doc()).status_code == 404
    assert env.client.put(url, headers=founder, json={"title": "x", "sections": []}).status_code == 422
    assert env.client.put(url, headers=founder, json={**_doc(), "extra": 1}).status_code == 422       # 모르는 칸을 받지 않는다
    big = {"title": "큰 문서", "sections": [
        {"title": f"s{i}", "rows": [{"label": f"r{j}", "value": "가" * 700} for j in range(24)]} for i in range(4)]}
    assert 4 * 24 * 700 > direct_documents.MAX_CHARS
    assert env.client.put(url, headers=founder, json=big).status_code == 422


def test_listing_delete_removes_the_documents_too(direct_env):
    env = direct_env
    owner, founder = env.signup("owner@example.com"), env.signup("founder@example.com")
    lid = env.publish(owner)
    iid = _thread(env, founder, lid)
    env.client.put(f"{env.base}/inquiries/{iid}/documents/proposal", headers=founder, json=_doc())
    assert env.client.delete(f"{env.base}/listings/{lid}", headers=owner).status_code == 204
    assert env.client.get(f"{env.base}/inquiries/{iid}", headers=founder).status_code == 404
