// Tells a visitor who leaves the site from one who only goes to another of its pages.
// Both end the page in the same way, but only the first ends the recording. The browser's
// Navigation API says where a page is going. It says nothing of a closed tab, which looks
// just like the browser's own Reload button, so that answer is 'unsure': a recording wrongly
// called complete would turn a success that was lost on its way into a failure.

export const watchDeparture = (win, listen) => {
  const { navigation } = win;
  // Where the page is going: 'site', 'elsewhere', or null when nothing said so.
  let heading = null;

  if (navigation?.addEventListener) {
    listen(navigation, 'navigate', event => {
      // Neither a route change nor a download ends the page.
      const downloads = typeof event.downloadRequest === 'string';
      if (event.hashChange || event.destination.sameDocument || downloads) return;
      const { origin, protocol } = new URL(event.destination.url, win.location.href);
      if (!/^https?:$/.test(protocol)) return;
      heading = origin === win.location.origin ? 'site' : 'elsewhere';
    });
    // A route change the page took over itself.
    listen(navigation, 'navigatesuccess', () => { heading = null; });
  }
  listen(win, 'pageshow', () => { heading = null; });

  return {
    // What this pagehide event means for the visit: 'left', 'stays' or 'unsure'.
    meaningOf(event) {
      if (heading) return heading === 'elsewhere' ? 'left' : 'stays';
      // Back and Forward may say nothing either, but then the browser usually keeps the
      // page to come back to.
      return event.persisted ? 'stays' : 'unsure';
    }
  };
};
