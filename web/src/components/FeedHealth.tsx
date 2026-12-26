import type { AppData } from '../data/snapshots';
import { eligiblePrices } from '../data/prices';
import { DEFAULT_VIEW } from '../state/viewState';

const timestamp = (value?: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, ' UTC') : 'Unknown';

export function FeedHealth({ data, asOf }: { data: AppData; asOf: number }) {
  const feeds = data.manifest.feeds;
  const day = data.market.usage?.find(u => u.platform === 'OpenRouter');
  const variants = data.market.usage?.filter(u => u.platform === 'OpenRouter' && !u.is_other_bucket) ?? [];
  const mapped = variants.filter(u => u.upstream_route_id).length;
  const unlisted = feeds.filter(feed => feed.status === 'unlisted').length;
  const problems = feeds.filter(feed => feed.status !== 'ok' && feed.status !== 'unlisted').length;
  const prices = eligiblePrices(data.market.prices, data.market.routes, DEFAULT_VIEW.filters, asOf);
  const routeIds = new Set(prices.map(price => price.route_id));
  const models = new Set(data.market.routes.filter(route => routeIds.has(route.id)).map(route => route.model_id));
  return <details className="feed-health"><summary>Data health · {feeds.length ? problems ? `${problems} ${problems === 1 ? 'feed needs' : 'feeds need'} attention` : unlisted ? `${unlisted} unlisted · remaining feeds accepted` : 'Latest recorded collections succeeded' : 'Collection status unknown'}</summary>
    <p>Fresh listed prices · {models.size} of {data.catalog.models.length} releases · {routeIds.size} routes. Quotes expire after 48 hours. Missing prices are unknown, never free.</p>
    {!!data.market.last_known_prices?.length && <p>{data.market.last_known_prices.length} expired quotes are kept as last-known evidence.</p>}
    {!!unlisted && <p>{unlisted} historical OpenRouter listings were absent from both the catalogue and the endpoint API. We continue to check them daily.</p>}
    {day && <p>Public prompt and completion tokens for {day.period_start} UTC, across all reasoning settings. {mapped} of {variants.length} named variants matched. Free and standard traffic are shown separately. Other traffic stays unassigned. Source: OpenRouter (<a href="https://openrouter.ai/rankings">openrouter.ai/rankings</a>), as of {day.source_as_of}. <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></p>}
    <p>Provider prices from models.dev reflect catalogue listings. Service availability is unverified.</p>
    <p>These are the collection results recorded in this published snapshot, not a live monitor. A successful collection does not mean every model has a reviewed price. New discoveries require review before publication.</p>
    <ul>{feeds.map((feed, index) => <li key={`${feed.source_id}-${index}`}><strong>{feed.source_id}{feed.url ? ` · ${feed.url.replace(/^https?:\/\/[^/]+\//, '')}` : ''}</strong><span>{feed.status === 'ok' ? 'Accepted' : feed.status === 'unlisted' ? 'Unlisted · historical only' : feed.status === 'stale' ? 'Refresh failed · retained data' : feed.status === 'error' ? 'Collection failed' : feed.status === 'partial' ? 'Partial collection' : 'Unknown'}</span><span>Last attempt: {timestamp(feed.attempted_at)}</span><span>Last accepted: {timestamp(feed.as_of)}{feed.record_count != null ? ` · ${feed.record_count} records` : ''}</span></li>)}</ul>
  </details>;
}
