/* V7 menu settings: orderView() markup, pointer drag and keyboard reorder.
   Loaded before app.js: entries, I, draft and moveMenu are only read at call time. */
(function () {
  'use strict';

  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  function currentOrder() {
    var items = Array.isArray(draft.items) ? draft.items : [];
    if (Array.isArray(draft.order) && draft.order.length) return draft.order.slice();
    var all = entries.map(function (_, i) { return i; });
    return items.concat(all.filter(function (i) { return items.indexOf(i) < 0; }));
  }

  /* Rows are rendered in draft.order (all 8 ids). moveMenu(id, index) receives the
     target index in that full order, 0-based. */
  window.orderView = function orderView() {
    var order = currentOrder().filter(id=>availableRows[id]);
    var items = Array.isArray(draft.items) ? draft.items : [];
    var rows = order.map(function (id, pos) {
      var entry = entries[id] || ['', 'Menu ' + id];
      var iconKey = entry[0];
      var label = entry[1];
      var name = esc(label);
      var on = items.indexOf(id) >= 0;
      var lastOn = on && items.length === 1;
      return '<div class="o7-row' + (on ? '' : ' is-off') + '" data-order-row="' + id + '" role="listitem">'
        + '<button type="button" class="o7-grip" data-order-handle="' + id + '"'
        + studioFr.order_63 + name + studioFr.order_64
        + studioFr.order_65 + I('GripVertical') + '</button>'
        + '<button type="button" class="edit8" data-a="symbol:' + id + studioFr.order_66 + name + studioFr.order_67 + name + '">' + symbolHTML(draft,id) + '</button>'
        + '<span class="o7-label" title="' + name + '">' + name + '</span>'
        + '<span class="o7-moves" role="group" aria-label="' + studioFr.order_471 + name + '">'
        + '<button type="button" class="o7-move" data-a="up:' + id + '" aria-label="' + studioFr.order_472 + name + '" title="' + studioFr.order_473 + '"'
        + (pos === 0 ? ' disabled' : '') + '>' + I('ArrowUp') + '</button>'
        + '<button type="button" class="o7-move" data-a="down:' + id + '" aria-label="' + studioFr.order_474 + name + '" title="' + studioFr.order_475 + '"'
        + (pos === order.length - 1 ? ' disabled' : '') + '>' + I('ArrowDown') + '</button>'
        + '</span>'
        + '<button type="button" class="o7-switch" data-a="item:' + id + '" role="switch" aria-checked="' + on + '"'
        + studioFr.order_68 + name + studioFr.order_69 + (lastOn ? ' disabled' : '') + '>'
        + '<span class="o7-knob" aria-hidden="true"></span></button>'
        + '</div>';
    }).join('');
    return '<div class="order7" role="list" aria-label="' + studioFr.order_476 + '">' + rows
      + '<span class="o7-live" role="status" aria-live="polite"></span></div>';
  };

  var drag = {
    id: null, pointerId: null, from: -1, target: -1,
    rows: [], container: null, handle: null
  };

  function rowsOf(container) {
    return Array.prototype.slice.call(container.querySelectorAll('[data-order-row]'));
  }

  function clearMarks() {
    drag.rows.forEach(function (el) {
      el.classList.remove('is-dragging', 'drop-before', 'drop-after');
    });
  }

  function markTarget(target) {
    drag.target = target;
    drag.rows.forEach(function (el, i) {
      el.classList.toggle('drop-before', i === target && target < drag.from);
      el.classList.toggle('drop-after', i === target && target > drag.from);
    });
  }

  function targetAt(clientY) {
    var best = drag.from;
    var bestDist = Infinity;
    drag.rows.forEach(function (el, i) {
      var r = el.getBoundingClientRect();
      var d = Math.abs(clientY - (r.top + r.height / 2));
      if (d < bestDist) { bestDist = d; best = i; }
    });
    return best;
  }

  function refocus(id) {
    requestAnimationFrame(function () {
      var root = document.querySelector('.order7');
      if (!root) return;
      var handle = root.querySelector('[data-order-handle="' + id + '"]');
      if (handle) handle.focus({ preventScroll: true });
      var live = root.querySelector('.o7-live');
      if (live) {
        var row = root.querySelector('[data-order-row="' + id + '"]');
        var label = row ? row.querySelector('.o7-label') : null;
        var pos = row ? rowsOf(root).indexOf(row) + 1 : 0;
        live.textContent = (label ? label.textContent : '') + ', position ' + pos + studioFr.order_477 + rowsOf(root).length;
      }
    });
  }

  function endDrag(cancel) {
    if (!drag.container) return;
    var id = drag.id, from = drag.from, target = drag.target;
    var handle = drag.handle, container = drag.container;
    var moved = !cancel && target !== from && target >= 0;
    clearMarks();
    container.classList.remove('is-dragging');
    try {
      if (handle && handle.hasPointerCapture && handle.hasPointerCapture(drag.pointerId)) {
        handle.releasePointerCapture(drag.pointerId);
      }
    } catch (_) {}
    drag.id = null; drag.pointerId = null; drag.from = -1; drag.target = -1;
    drag.rows = []; drag.container = null; drag.handle = null;
    if (moved) {
      if (typeof moveMenu === 'function') moveMenu(id, target);
      refocus(id);
    }
  }

  document.addEventListener('pointerdown', function (e) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    var handle = e.target && e.target.closest && e.target.closest('.order7 [data-order-handle]');
    if (!handle || handle.disabled) return;
    var container = handle.closest('.order7');
    var row = handle.closest('[data-order-row]');
    if (!container || !row) return;
    var rows = rowsOf(container);
    var from = rows.indexOf(row);
    if (from < 0) return;
    drag.id = +row.dataset.orderRow;
    drag.pointerId = e.pointerId;
    drag.from = from;
    drag.target = from;
    drag.rows = rows;
    drag.container = container;
    drag.handle = handle;
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    handle.focus({ preventScroll: true });
    row.classList.add('is-dragging');
    container.classList.add('is-dragging');
    e.preventDefault();
  }, { passive: false });

  document.addEventListener('pointermove', function (e) {
    if (!drag.container || drag.pointerId !== e.pointerId) return;
    var target = targetAt(e.clientY);
    if (target !== drag.target) markTarget(target);
    e.preventDefault();
  }, { passive: false });

  document.addEventListener('pointerup', function (e) {
    if (drag.container && drag.pointerId === e.pointerId) endDrag(false);
  });

  document.addEventListener('pointercancel', function (e) {
    if (drag.container && drag.pointerId === e.pointerId) endDrag(true);
  });

  document.addEventListener('keydown', function (e) {
    var handle = e.target && e.target.closest && e.target.closest('.order7 [data-order-handle]');
    if (!handle || e.altKey || e.ctrlKey || e.metaKey) return;
    if (['ArrowUp', 'ArrowDown', 'Home', 'End'].indexOf(e.key) < 0) return;
    e.preventDefault();
    var container = handle.closest('.order7');
    var rows = rowsOf(container);
    var row = handle.closest('[data-order-row]');
    var from = rows.indexOf(row);
    if (from < 0) return;
    var target = from;
    if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = rows.length - 1;
    else target = Math.max(0, Math.min(rows.length - 1, from + (e.key === 'ArrowUp' ? -1 : 1)));
    if (target === from) return;
    var id = +row.dataset.orderRow;
    if (typeof moveMenu === 'function') moveMenu(id, target);
    refocus(id);
  });
})();
