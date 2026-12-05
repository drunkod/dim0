"""Exercise the actual stateless Jazz newsletter FastAPI adapter with controlled ports."""

from fastapi.testclient import TestClient

from topix.agents.datatypes.annotations import SearchResult
from topix.agents.datatypes.outputs import TopicTracker
from topix.agents.newsfeed import jazz_service as service
from topix.agents.newsfeed.pipeline import NewsfeedPipeline
from topix.datatypes.newsfeed.newsfeed import Newsfeed, NewsfeedProperties
from topix.datatypes.property import MultiSourceProperty
from topix.datatypes.resource import RichText


def test_jazz_newsletter_wire_and_saved_tracker(monkeypatch):
    """Reuse the original conversion and verify the actual authenticated HTTP response."""
    token = "fixture-only"
    config = object()
    tracker = TopicTracker(description="Initial", sub_topics=["Sub"], keywords=["Old"], seed_sources=["example.com"])
    calls = []
    convert = NewsfeedPipeline._convert_topic_to_subscription

    class _Pipeline:
        _convert_topic_to_subscription = staticmethod(convert)

        async def create_subscription(self, topic, raw_description):
            calls.append(("create", topic, raw_description))
            return convert(topic, raw_description, tracker)

        async def collect_and_synthesize(self, subscription, history):
            calls.append(("collect", subscription.properties.description.text,
                          subscription.properties.keywords.texts, NewsfeedPipeline._extract_existing_urls(self, history)))
            return Newsfeed(
                subscription_id=subscription.id,
                content=RichText(markdown="# Controlled article"),
                properties=NewsfeedProperties(news_grid=MultiSourceProperty(sources=[
                    SearchResult(url="https://example.com/new", title="New", source_domain="example.com"),
                ])),
            )

    def _from_config(received, *, stateless):
        assert received is config
        assert stateless is True
        return _Pipeline()

    monkeypatch.setenv("PATCHBOARD_NEWSFEED_PIPELINE_TOKEN", token)
    monkeypatch.setattr(service, "configured_pipeline", lambda: config)
    monkeypatch.setattr(service.NewsfeedPipeline, "from_config", _from_config)
    client = TestClient(service.app)
    headers = {"Authorization": f"Bearer {token}"}
    assert client.get("/capabilities").status_code == 401
    assert client.get("/capabilities", headers=headers).json() == {"available": True}
    body = {"topic": "Fixture", "rawDescription": "Original description",
            "history": [{"url": "https://example.com/old", "title": "Old"}]}
    assert client.post("/generate", json=body).status_code == 401
    assert not calls
    first = client.post("/generate", json=body, headers=headers)
    assert first.status_code == 200
    assert first.json()["article"] == "# Controlled article"
    assert first.json()["tracker"] == {"description": "Initial", "subTopics": ["Sub"], "keywords": ["Old"], "seedSources": ["example.com"]}
    assert first.json()["sources"][0]["sourceDomain"] == "example.com"
    assert calls[0] == ("create", "Fixture", "Original description")
    assert calls[1] == ("collect", "Initial", ["Old"], [("https://example.com/old", "Old")])
    saved = {"description": "Edited", "subTopics": ["Sub"], "keywords": ["New"], "seedSources": ["example.org"]}
    second = client.post("/generate", json={**body, "tracker": saved}, headers=headers)
    assert second.status_code == 200
    assert second.json()["tracker"] == saved
    assert len(calls) == 3
    assert calls[2][:3] == ("collect", "Edited", ["New"])
    assert calls[2][3] == calls[1][3]
    assert client.post("/generate", json={**body, "extra": True}, headers=headers).status_code == 422
    monkeypatch.setattr(service, "configured_pipeline", lambda: None)
    assert client.get("/capabilities", headers=headers).json() == {"available": False}
    assert client.post("/generate", json=body, headers=headers).status_code == 503
    assert len(calls) == 3
