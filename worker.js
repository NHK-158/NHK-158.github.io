export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/news') {
      return Response.redirect(`${url.origin}/news/${url.search}`, 308);
    }

    if (url.pathname.startsWith('/news/')) {
      const targetUrl = new URL(request.url);
      const strippedPath = url.pathname.slice('/news'.length);
      targetUrl.pathname = strippedPath || '/';
      return env.NEWS.fetch(new Request(targetUrl.toString(), request));
    }

    return env.ASSETS.fetch(request);
  },
};
