/* dc-lite: tiny stand-in for the canvas component runtime, enough for this site.
   Supports {{holes}} in attributes and text, event holes, setState, <sc-if>, <sc-for>. */
(function () {
  function get(obj, path) {
    return path.split('.').reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj);
  }
  function holeName(t) { var m = /^\s*\{\{\s*([^}]+?)\s*\}\}\s*$/.exec(t || ''); return m ? m[1] : null; }
  function fill(t, scope) {
    return t.replace(/\{\{\s*([^}]+?)\s*\}\}/g, function (_, k) {
      var v = evalHole(k, scope); return v == null ? '' : String(v);
    });
  }
  function evalHole(k, scope) {
    if (k === 'true') return true; if (k === 'false') return false;
    if (/^-?\d+(\.\d+)?$/.test(k)) return Number(k);
    if (/^'.*'$|^".*"$/.test(k)) return k.slice(1, -1);
    return get(scope, k);
  }
  var EV = { onclick: 'click', onchange: 'input', oninput: 'input', onsubmit: 'submit', onkeydown: 'keydown',
             onmouseenter: 'mouseenter', onmouseleave: 'mouseleave', onfocus: 'focus', onblur: 'blur' };

  function DCLogic(props) { this.props = props || {}; this.state = this.state || {}; }
  DCLogic.prototype.setState = function (p) {
    var n = typeof p === 'function' ? p(this.state, this.props) : p;
    this.state = Object.assign({}, this.state, n);
    if (this.__mount) this.__render();
  };
  DCLogic.prototype.__render = function () {
    var vals = this.renderVals ? (this.renderVals() || {}) : {};
    this.__vals = vals;
    render(this.__root, this.__tpl, vals, this);
  };
  window.DCLogic = DCLogic;

  /* A template is the original children of the root, kept as a <template>.
     Each render rebuilds only the dynamic parts: we keep a static copy and patch bindings. */
  function render(root, tpl, vals, inst) {
    if (!inst.__built) {
      var frag = tpl.content.cloneNode(true);
      inst.__bind = [];
      walk(frag, vals, inst.__bind, inst);
      root.appendChild(frag);
      inst.__built = true;
    } else {
      inst.__bind.forEach(function (b) { b(vals); });
    }
  }

  function walk(node, scope, binds, inst) {
    var kids = Array.prototype.slice.call(node.childNodes);
    kids.forEach(function (el) {
      if (el.nodeType === 3) {
        if (el.nodeValue.indexOf('{{') >= 0) {
          var t = el.nodeValue;
          var upd = function (s) { el.nodeValue = fill(t, s); };
          upd(scope); binds.push(function (v) { upd(scopeOf(scope, v)); });
        }
        return;
      }
      if (el.nodeType !== 1) return;
      var tag = el.tagName.toLowerCase();
      if (tag === 'sc-if' || tag === 'sc-for') { structural(el, scope, binds, inst); return; }
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        if (a.value.indexOf('{{') < 0) return;
        var name = a.name, t = a.value;
        if (EV[name] || /^on/.test(name)) {
          el.removeAttribute(name);
          var k = holeName(t), ev = EV[name] || name.slice(2);
          if (ev === 'input' && el.tagName === 'INPUT' && el.type !== 'range' && el.type !== 'text') ev = 'change';
          var cur = scope;
          binds.push(function (v) { cur = scopeOf(scope, v); });
          el.addEventListener(ev, function (e) { var f = evalHole(k, cur); if (typeof f === 'function') f(e); });
          return;
        }
        var upd = function (s) {
          var hk = holeName(t), v = hk ? evalHole(hk, s) : fill(t, s);
          if (name === 'value' && 'value' in el) { el.value = v == null ? '' : v; }
          else if (v === false || v == null) el.removeAttribute(name);
          else el.setAttribute(name, v === true ? '' : String(v));
        };
        upd(scope); binds.push(function (v) { upd(scopeOf(scope, v)); });
      });
      walk(el, scope, binds, inst);
    });
  }
  /* nested scopes: top-level binds receive fresh vals; loop scopes are rebuilt with their parent */
  function scopeOf(scope, v) { return scope.__item ? scope : v; }

  function structural(el, scope, binds, inst) {
    var tag = el.tagName.toLowerCase();
    var anchor = document.createComment(tag);
    el.parentNode.replaceChild(anchor, el);
    var tplKids = Array.prototype.slice.call(el.childNodes);
    var holder = document.createElement('template');
    tplKids.forEach(function (k) { holder.content.appendChild(k); });
    var live = [];
    var key = holeName(el.getAttribute(tag === 'sc-if' ? 'value' : 'list'));
    var as = el.getAttribute('as') || 'item';
    var upd = function (s) {
      live.forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
      live = [];
      var v = evalHole(key, s);
      var items = tag === 'sc-if' ? (v ? [null] : []) : (Array.isArray(v) ? v : []);
      items.forEach(function (it, i) {
        var sc = s;
        if (tag === 'sc-for') { sc = Object.create(s); sc[as] = it; sc.index = i; sc.__item = true; }
        var frag = holder.content.cloneNode(true);
        var sub = [];
        walk(frag, sc, sub, inst);
        Array.prototype.slice.call(frag.childNodes).forEach(function (n) { live.push(n); });
        anchor.parentNode.insertBefore(frag, anchor);
      });
    };
    upd(scope);
    binds.push(function (v) { upd(scope.__item ? scope : v); });
  }

  /* mount a component: tpl = <template> holding its markup; host = element to render into (before = insert before this node) */
  window.__dcMount = function (tpl, Comp, host, before) {
    var inst = new Comp({});
    var t = document.createElement('template');
    t.content.appendChild(tpl.content.cloneNode(true));
    inst.__tpl = t; inst.__mount = true;
    inst.__root = { appendChild: function (f) { before ? host.insertBefore(f, before) : host.appendChild(f); } };
    inst.__render();
    if (inst.componentDidMount) inst.componentDidMount();
    return inst;
  };
})();
