/** Client-side hash router supporting all Represent screens and back navigation. */

class RepresentRouter {
  constructor() {
    this.history = [];
    this.listeners = new Set();
    window.addEventListener('hashchange', () => this.notify());
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const route = this.getRoute();
    for (const fn of this.listeners) fn(route);
  }

  getRoute() {
    const rawFull = (window.location.hash || '').replace(/^#\/?/, '').trim();
    const [raw, queryStr = ''] = rawFull.split('?');
    const query = Object.fromEntries(new URLSearchParams(queryStr).entries());
    if (!raw) return { name: 'auto', params: {}, query };
    const parts = raw.split('/').filter(Boolean);
    if (parts[0] === 'friend' && parts[1]) {
      return { name: 'friend', params: { id: decodeURIComponent(parts[1]) }, query };
    }
    if (parts[0] === 'gym' && parts[1] === 'active') {
      return { name: 'gym-active', params: {}, query };
    }
    if (parts[0] === 'nutrition' && parts[1] === 'scan') {
      return { name: 'nutrition-scan', params: {}, query };
    }
    if (parts[0] === 'nutrition' && parts[1] === 'meal') {
      return { name: 'nutrition-meal', params: {}, query };
    }
    const valid = ['login', 'onboarding', 'today', 'gym', 'nutrition', 'trackers', 'friends'];
    if (valid.includes(parts[0])) {
      return { name: parts[0], params: {}, query };
    }
    return { name: 'today', params: {}, query };
  }

  navigate(hashPath) {
    const target = hashPath.startsWith('#') ? hashPath : `#/${hashPath.replace(/^\//, '')}`;
    const current = window.location.hash || '#/today';
    if (current !== target) {
      this.history.push(current);
      window.location.hash = target;
    } else {
      this.notify();
    }
  }

  back(fallback = '#/today') {
    if (this.history.length > 0) {
      const prev = this.history.pop();
      window.location.hash = prev;
    } else {
      window.location.hash = fallback;
    }
  }
}

export const router = new RepresentRouter();
