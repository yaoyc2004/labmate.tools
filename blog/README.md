# Publishing on the Labmate blog

The public index is `/blog/`. Each guide lives at `/blog/<slug>/` and is served from `blog/<slug>/index.html`. The index and articles are static HTML.

1. Copy the article template below into a new `blog/<slug>/index.html` file. Use a short, lowercase, hyphenated slug. Replace the title, description, canonical and share URLs, publication date, and body. Use an article-specific share image when one is available.
2. Add an entry to the article list in `blog/index.html`, newest first:

   ```html
   <li>
     <article>
       <h3><a href="/blog/article-slug/">Article title</a></h3>
       <p>One sentence about what the article helps the reader do.</p>
       <time class="blog-date" datetime="YYYY-MM-DD">Month D, YYYY</time>
     </article>
   </li>
   ```

   For the first article, replace the empty-state div with a `<ul class="blog-entries">` containing this entry. Change the blog index robots directive from `noindex, follow` to `index, follow, max-image-preview:large` and add the index URL to `sitemap.xml`.

3. Add the new article URL and its publication date to `sitemap.xml`. Open the page at desktop and mobile widths and check the list entry, share metadata and tool links.

## Article template

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
<!-- ga:start -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-KC5XH71KYR"></script>
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', 'G-KC5XH71KYR', { page_location: location.origin + location.pathname + location.search });
</script>
<!-- ga:end -->
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Article title | labmate.tools</title>
  <meta name="description" content="A short description of what the reader will learn.">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta name="theme-color" content="#F2EDDF">
  <link rel="canonical" href="https://labmate.tools/blog/article-slug/">
  <meta property="og:site_name" content="labmate.tools">
  <meta property="og:type" content="article">
  <meta property="og:title" content="Article title | labmate.tools">
  <meta property="og:description" content="A short description of what the reader will learn.">
  <meta property="og:url" content="https://labmate.tools/blog/article-slug/">
  <meta property="og:image" content="https://labmate.tools/assets/og/home.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Serif:ital,wght@0,500;0,600;0,700;1,400;1,500&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="/assets/styles.css?v=2">
  <link rel="stylesheet" href="/blog/blog.css">
  <meta property="article:published_time" content="YYYY-MM-DD">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="page">
  <header class="masthead">
    <a class="brand" href="/" aria-label="labmate.tools home">
      <img src="/assets/logo.svg" alt="" width="38" height="38">
      <span class="wordmark"><b>labmate</b><span class="dot">.</span><span class="tld">tools</span></span>
    </a>
    <nav aria-label="Main">
      <a href="/">ALL TOOLS</a>
      <a href="/blog/">BLOG</a>
    </nav>
  </header>
  <main id="main" class="blog-main" tabindex="-1">
    <article>
      <header class="blog-intro">
        <h1>Article title</h1>
        <p class="blog-lede">Summarize the problem and the outcome in one or two sentences.</p>
        <p class="blog-date"><time datetime="YYYY-MM-DD">Month D, YYYY</time></p>
      </header>
      <div class="blog-prose">
        <h2>A descriptive section heading</h2>
        <p>Explain when the reader would use this workflow. Include a worked example and link to supporting sources where they help.</p>
        <p><a href="/tools/tool-slug/">Open the Tool Name</a></p>
      </div>
    </article>
  </main>
  <footer class="colophon blog-footer">
    <span>LABMATE.TOOLS</span>
    <span><a href="/about/">ABOUT</a> · <a href="/contact/">CONTACT</a> · <a href="/privacy/">PRIVACY</a></span>
  </footer>
</div>
</body>
</html>
```
