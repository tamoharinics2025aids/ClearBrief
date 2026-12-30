import pytest
from fastapi.testclient import TestClient

from backend import main


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DB_PATH", tmp_path / "test.sqlite3")
    return TestClient(main.app)


def test_quote_check_ignores_case_and_extra_spaces():
    assert main.quote_is_in_sources(
        "  OUR   SHOP is  OPEN ",
        ["Please visit our shop\nis open tomorrow."],
    )
    assert not main.quote_is_in_sources("made-up deadline", ["We need a website."])


def test_score_uses_default_priority_for_confirmed_items():
    confirmed = [
        main.ConfirmedItem(
            id="c-purpose",
            category="purpose",
            text="A shop website",
            quote="shop website",
            source="message",
        ),
        main.ConfirmedItem(
            id="c-payment",
            category="payment",
            text="Accept cash",
            quote="cash",
            source="message",
        ),
    ]
    missing = [
        main.MissingItem(
            id="m-budget", category="budget", text="Budget", priority="High"
        ),
        main.MissingItem(
            id="m-care", category="maintenance", text="Ongoing help", priority="Low"
        ),
    ]
    assert main.calculate_score(confirmed, missing) == 50


def test_invalid_confirmed_quote_moves_to_missing_with_one_question():
    result = main.AIResult(
        title="Project",
        summary="A short project summary.",
        confirmed=[
            main.AIConfirmed(
                category="purpose",
                text="Make a booking website",
                quote="invented booking requirement",
            )
        ],
        missing=[],
        questions=[],
    )
    brief = main.assign_ids(result, "I need a simple website for my shop.")
    corrected = main.enforce_quote_integrity(brief, ["I need a simple website for my shop."])
    assert corrected.confirmed == []
    assert len(corrected.missing) == len(corrected.questions) == 1
    assert corrected.questions[0].missing_id == corrected.missing[0].id


def test_same_category_can_have_multiple_confirmed_and_missing_items():
    result = main.AIResult(
        title="Store",
        summary="A store site.",
        confirmed=[
            main.AIConfirmed(
                category="features",
                text="Show opening hours",
                quote="show opening hours",
            ),
            main.AIConfirmed(
                category="features",
                text="Show the location",
                quote="show the location",
            ),
        ],
        missing=[
            main.AIMissing(
                category="features",
                text="Whether visitors can book",
                priority="Medium",
            )
        ],
        questions=[
            main.AIQuestion(missing_index=0, text="Should visitors be able to book?")
        ],
    )
    brief = main.assign_ids(
        result,
        "The site should show opening hours and show the location.",
    )
    assert len(brief.confirmed) == 2
    assert len(brief.missing) == len(brief.questions) == 1
    assert len({item.id for item in brief.confirmed + brief.missing}) == 3


def test_health_analyse_update_edit_and_exports(client, monkeypatch):
    ai_result = main.AIResult(
        title="Shop website",
        summary="A simple website for a local shop.",
        confirmed=[
            main.AIConfirmed(
                category="purpose",
                text="Build a website for a local shop",
                quote="website for a local shop",
            )
        ],
        missing=[
            main.AIMissing(
                category="budget", text="The project budget", priority="Medium"
            )
        ],
        questions=[
            main.AIQuestion(
                missing_index=0, text="What budget should we plan for?"
            )
        ],
    )
    monkeypatch.setattr(main, "generate_ai_result", lambda _message: ai_result)

    assert client.get("/api/health").json() == {"status": "ok"}
    response = client.post(
        "/api/analyse",
        json={"message": "I want a website for a local shop with helpful information."},
    )
    assert response.status_code == 200
    brief = response.json()
    assert brief["score"] == 60
    assert brief["confirmed"][0]["quote"] in "I want a website for a local shop with helpful information."
    question_id = brief["questions"][0]["id"]

    response = client.post(
        "/api/update",
        json={
            "brief_id": brief["id"],
            "answers": [{"question_id": question_id, "answer": "I don't know"}],
        },
    )
    assert response.status_code == 200
    assert len(response.json()["missing"]) == 1

    response = client.post(
        "/api/update",
        json={
            "brief_id": brief["id"],
            "answers": [{"question_id": question_id, "answer": "The budget is 500 dollars"}],
        },
    )
    assert response.status_code == 200
    updated = response.json()
    assert updated["missing"] == []
    assert updated["confirmed"][-1]["source"] == "answer"
    assert updated["score"] == 100

    edited = dict(updated)
    edited["title"] = "Updated shop website"
    edited["confirmed"] = [
        {**updated["confirmed"][0], "source": "answer"}
    ]
    response = client.put(f"/api/brief/{brief['id']}", json=edited)
    assert response.status_code == 200
    assert response.json()["title"] == "Updated shop website"
    assert response.json()["confirmed"][0]["source"] == "message"

    pdf = client.get(f"/api/brief/{brief['id']}/pdf")
    docx = client.get(f"/api/brief/{brief['id']}/docx")
    assert pdf.status_code == docx.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert docx.content[:2] == b"PK"


def test_saved_sample_is_available_without_gemini(client, monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    for sample, title in (
        ("bakery", "Neighborhood bakery website"),
        ("gym", "Gym class booking app"),
        ("college", "College arts festival website"),
    ):
        response = client.post(f"/api/sample/{sample}")
        assert response.status_code == 200
        body = response.json()
        assert body["label"] == "Saved example"
        assert body["brief"]["title"] == title
        assert body["brief"]["score"] == main.calculate_score(
            [main.ConfirmedItem.model_validate(item) for item in body["brief"]["confirmed"]],
            [main.MissingItem.model_validate(item) for item in body["brief"]["missing"]],
        )


def test_invalid_ai_json_is_retried_once(monkeypatch):
    class FakeModels:
        calls = 0

        def generate_content(self, **_kwargs):
            self.calls += 1
            response_text = "not json"
            if self.calls == 2:
                response_text = main.AIResult(
                    title="Brief",
                    summary="A short brief.",
                    confirmed=[],
                    missing=[],
                    questions=[],
                ).model_dump_json()
            return type("Response", (), {"text": response_text})()

    models = FakeModels()
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(
        "google.genai.Client",
        lambda **_kwargs: type("Client", (), {"models": models})(),
    )
    result = main.generate_ai_result("A sufficiently long project request.")
    assert result.title == "Brief"
    assert models.calls == 2


def test_analyse_rejects_short_request(client):
    response = client.post("/api/analyse", json={"message": "too short"})
    assert response.status_code == 422


def test_built_frontend_is_served(client):
    if not (main.DIST_DIR / "index.html").exists():
        pytest.skip("Build the frontend to test static serving.")
    response = client.get("/")
    assert response.status_code == 200
    assert "ClearBrief" in response.text
