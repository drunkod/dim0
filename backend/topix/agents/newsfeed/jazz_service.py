"""Stateless, opt-in adapter for the original newsletter generation pipeline.

Run separately from the legacy API. It never opens a subscription/content store;
Jazz supplies the topic and prior source history and commits the result.
"""
import hmac
import os

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from topix.agents.datatypes.annotations import SearchResult
from topix.agents.datatypes.outputs import TopicTracker
from topix.agents.newsfeed.config import NewsfeedPipelineConfig
from topix.agents.newsfeed.pipeline import NewsfeedPipeline
from topix.config import catalog
from topix.datatypes.newsfeed.newsfeed import Newsfeed, NewsfeedProperties
from topix.datatypes.property import MultiSourceProperty
from topix.datatypes.resource import RichText

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class HistorySource(BaseModel):
    """One previously collected source supplied by Jazz."""

    model_config = ConfigDict(extra="forbid")
    url: str = Field(max_length=2048)
    title: str = Field(max_length=1000)


class Tracker(BaseModel):
    """Validated saved tracker with the existing JSON wire aliases."""

    model_config = ConfigDict(extra="forbid")
    description: str = Field(max_length=12000)
    sub_topics: list[str] = Field(alias="subTopics", max_length=100)
    keywords: list[str] = Field(max_length=300)
    seed_sources: list[str] = Field(alias="seedSources", max_length=300)


class GenerationInput(BaseModel):
    """Account-independent generation input from the Jazz service."""

    model_config = ConfigDict(extra="forbid")
    topic: str = Field(min_length=1, max_length=2000)
    raw_description: str = Field(alias="rawDescription", max_length=4000)
    history: list[HistorySource] = Field(max_length=3000)
    tracker: Tracker | None = None


def authorize(authorization: str | None) -> None:
    """Require the configured private pipeline bearer token."""
    token = os.environ.get("PATCHBOARD_NEWSFEED_PIPELINE_TOKEN", "").strip()
    if not token or not hmac.compare_digest(authorization or "", "Bearer " + token):
        raise HTTPException(status_code=401, detail="UNAUTHORIZED")


def configured_pipeline() -> NewsfeedPipelineConfig | None:
    """Check original configured search/model ports without making a paid call."""
    config = NewsfeedPipelineConfig.from_yaml(os.getenv("PATCHBOARD_NEWSFEED_CONFIG") or None)
    if not catalog.available_llms():
        return None
    keys = {
        "openai": "OPENAI_API_KEY",
        "linkup": "LINKUP_API_KEY",
        "tavily": "TAVILY_API_KEY",
        "perplexity": "PERPLEXITY_API_KEY",
        "exa": "EXA_API_KEY",
    }
    for agent in (config.topic_setup, config.collector):
        key = keys.get(agent.web_search.search_engine.value)
        if not key or not os.getenv(key, "").strip():
            return None
    return config


@app.get("/capabilities")
async def capabilities(authorization: str | None = Header(default=None)):
    """Report original pipeline configuration without invoking providers."""
    authorize(authorization)
    try:
        available = configured_pipeline() is not None
    except Exception:
        available = False
    return {"available": available}


@app.post("/generate")
async def generate(body: GenerationInput, authorization: str | None = Header(default=None)):
    """Generate from supplied Jazz input without persisting legacy content."""
    authorize(authorization)
    try:
        config = configured_pipeline()
    except Exception:
        config = None
    if config is None:
        raise HTTPException(status_code=503, detail="PROVIDER_UNAVAILABLE")
    try:
        pipeline = NewsfeedPipeline.from_config(config, stateless=True)
        if body.tracker:
            t = body.tracker
            tracker = TopicTracker(
                description=t.description, sub_topics=t.sub_topics,
                keywords=t.keywords, seed_sources=t.seed_sources,
            )
            subscription = pipeline._convert_topic_to_subscription(body.topic, body.raw_description, tracker)
        else:
            subscription = await pipeline.create_subscription(body.topic, body.raw_description)
        props = subscription.properties
        tracker_result = {
            "description": props.description.text or "",
            "subTopics": props.sub_topics.texts or [],
            "keywords": props.keywords.texts or [],
            "seedSources": props.seed_sources.texts or [],
        }
        # The existing collector only reads historical source URL/title pairs.
        # Reconstruct a transient value, never create a legacy resource record.
        history = [Newsfeed(
            subscription_id=subscription.id, content=RichText(markdown=""),
            properties=NewsfeedProperties(news_grid=MultiSourceProperty(
                sources=[SearchResult(url=s.url, title=s.title) for s in body.history]
            )),
        )] if body.history else []
        result = await pipeline.collect_and_synthesize(subscription, history=history)
        rename = {"cover_image": "coverImage", "source_domain": "sourceDomain", "published_at": "publishedAt"}
        sources = [
            {rename.get(k, k): v for k, v in source.model_dump(exclude_none=True).items()}
            for source in result.properties.news_grid.sources or []
        ]
        if not result.content.markdown.strip() or not sources:
            raise HTTPException(status_code=502, detail="GENERATION_FAILED")
        return {"article": result.content.markdown, "sources": sources, "tracker": tracker_result}
    except HTTPException:
        raise
    except Exception as error:
        # Keep the original provider quota signal; do not disclose provider
        # response bodies, credentials, or raw exception messages.
        status = getattr(error, "status_code", None)
        if status == 429:
            raise HTTPException(status_code=429, detail="PROVIDER_QUOTA") from None
        raise HTTPException(status_code=502, detail="GENERATION_FAILED") from None
