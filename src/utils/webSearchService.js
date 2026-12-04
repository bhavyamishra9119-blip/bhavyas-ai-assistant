/**
 * Live Web Search Service
 * Real-time web retrieval via DuckDuckGo Instant Answer API & search aggregation
 */

export async function performWebSearch(query) {
  const cleanQuery = (query || '').trim();
  if (!cleanQuery) return { query: '', summary: '', results: [] };

  const timedFetchJson = async (targetUrl, timeoutMs = 3500) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(targetUrl, { signal: ctrl.signal });
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const encoded = encodeURIComponent(cleanQuery);
    let summary = '';
    const results = [];

    // 1. Primary: Same-origin /api/search (Tavily AI Search with DuckDuckGo server fallback)
    const isMobileEnv = typeof window !== 'undefined' && (
      Boolean(window.Capacitor?.isNativePlatform?.()) ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:'
    );
    const searchEndpoint = `${isMobileEnv ? 'https://bhavyas-ai-assistant.vercel.app' : ''}/api/search?q=${encoded}`;
    const serverData = await timedFetchJson(searchEndpoint, 3500);

    if (serverData) {
      if (serverData.answer) summary = serverData.answer;
      if (Array.isArray(serverData.results) && serverData.results.length > 0) {
        serverData.results.forEach((item) => {
          results.push({
            title: item.title || cleanQuery,
            snippet: item.snippet || '',
            url: item.url || '',
            source: item.url ? new URL(item.url).hostname.replace('www.', '') : 'Tavily Search'
          });
        });
      }
      if (!summary && serverData.AbstractText) {
        summary = serverData.AbstractText;
        results.push({
          title: serverData.Heading || cleanQuery,
          snippet: serverData.AbstractText,
          url: serverData.AbstractURL || `https://duckduckgo.com/?q=${encoded}`,
          source: serverData.AbstractSource || 'DuckDuckGo Knowledge'
        });
      }
    }

    // 2. Fallback: Direct DuckDuckGo Instant Answers + Wikipedia Summary in parallel
    if (results.length === 0) {
      const [ddgData, wikiData] = await Promise.all([
        timedFetchJson(`https://api.duckduckgo.com/?q=${encoded}&format=json&no_html=1&skip_disambig=1`, 3000),
        timedFetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encoded}`, 3000)
      ]);

      if (ddgData?.AbstractText) {
        summary = ddgData.AbstractText;
        results.push({
          title: ddgData.Heading || cleanQuery,
          snippet: ddgData.AbstractText,
          url: ddgData.AbstractURL || `https://duckduckgo.com/?q=${encoded}`,
          source: ddgData.AbstractSource || 'DuckDuckGo Knowledge'
        });
      }
      if (Array.isArray(ddgData?.RelatedTopics)) {
        ddgData.RelatedTopics.slice(0, 3).forEach((topic) => {
          if (topic.Text && topic.FirstURL) {
            results.push({
              title: topic.Text.split(' - ')[0] || cleanQuery,
              snippet: topic.Text,
              url: topic.FirstURL,
              source: new URL(topic.FirstURL).hostname.replace('www.', '')
            });
          }
        });
      }
      if (wikiData?.extract) {
        if (!summary) summary = wikiData.extract;
        results.push({
          title: wikiData.title || cleanQuery,
          snippet: wikiData.extract,
          url: wikiData.content_urls?.desktop?.page || `https://en.wikipedia.org/${encoded}`,
          source: 'wikipedia.org'
        });
      }
    }

    return {
      query: cleanQuery,
      summary,
      results
    };
  } catch (err) {
    console.warn('Web search request failed:', err);
    return {
      query: cleanQuery,
      summary: '',
      results: []
    };
  }
}
