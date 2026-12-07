/**
 * HDL V2 — Healthspan Timeline, the trajectory's new-path line (plan 40, A4 with its review addendum, item 1).
 *
 * The new design draws the report's chart engine (root.HDLTrajectoryChart, hdl-trajectory-chart-hero.js) once at
 * today's pace and owns one extra <path> for the new path; this file gives that path its points and moves it. The
 * engine is shared with the report page, the consultation and today's Timeline on LIVE, so it is never edited: its two
 * projection generators (:71-136) are copied here with the slider's pace as the target, in place of today's pace
 * x 0.75 and x 1.30. Neither the band curve nor the old look's blend into it (newPathD in hdlv2-healthspan-timeline.js):
 * that blend is the sudden drop. Every number is the engine's except MS (the addendum's "about 300 ms") and 0.005
 * (the old look's own "same pace" test in hdlv2-healthspan-timeline.js); the vault log
 * evidence/2026-12-05_plan_40/agents/a4-traj.md traces each one to its line.
 * Plan 43, behind hdlv2_ff_ht_traj_two_lines: arc() draws a path as one plain curve from today's point down to the floor
 * in the year the Timeline model gives, so the engine's two lines can stay and follow; no engine curve maths is copied.
 * Plan 44: the curve leaves today's point in the blue line's own direction (scaled by the path's pace), so there is no
 * corner at the dot; the engine is read only through interpolateHealthForRate.
 * Plan 54, behind hdlv2_ff_ht_paths_v2: bump() draws a better pace as arc() with the engine's own small rise after today
 * (generateOptimistic's sizing, now lift()) and an end above the bottom. A pace equal to today's or worse stays arc().
 */
(function (root) {
  'use strict';

  // The engine's plot box (MARGIN, CW, CH, CHART_MAX_AGE; the old look keeps the same mirror); a test pins it.
  var TRAJ = { left: 55, top: 30, w: 780 - 55 - 30, h: 440 - 30 - 50, maxAge: 120 };
  var MS = 300;
  // The engine's DECLINE_EXPONENT (:16, not exported), the bend of its band curves; a test pins the two equal.
  var BEND = 1.8;
  var running = new WeakMap();

  // generateOptimistic (:71-108) aimed at `target`. The engine keys the rise to today's pace (:73-77), so even a tiny
  // move would rise the full height: the height is shared out by the size of the shift instead, and equals the
  // engine's own when the target is the engine's own (today's pace x 0.75, floored at 0.70).
  // Plan 54: generateOptimistic's sizing (:73-77 shared out), for it and for bump(): the rise (potential), the top it
  // reaches (ceiling, never above 95) and the move against the engine's own (share, never above 1).
  function lift(startHealth, currentRate, target) {
    var full = currentRate >= 1.1
      ? Math.min(18, (currentRate - 0.85) * 20)
      : currentRate >= 1.0
        ? Math.min(12, (currentRate - 0.85) * 15)
        : Math.min(7, Math.max(2, (100 - startHealth) * 0.12));
    var cap = currentRate >= 1.1 ? 18 : currentRate >= 1.0 ? 12 : 7;
    // at or under the 0.70 floor the engine's own shift is nil; its unfloored one (x 0.25) keeps the share in proportion
    var engineShift = currentRate - Math.max(0.70, currentRate * 0.75);
    var share = (currentRate - target) / (engineShift > 0 ? engineShift : currentRate * 0.25);
    var potential = Math.min(cap, full * share);
    return { potential: potential, ceiling: Math.min(95, startHealth + potential), share: Math.min(1, share) };
  }

  function generateOptimistic(startAge, startHealth, currentRate, target) {
    var improvedRate = Math.max(0.70, target);
    var L = lift(startHealth, currentRate, target), improvementPotential = L.potential, ceiling = L.ceiling;
    var riseDuration = Math.min(8, Math.max(3, improvementPotential * 0.5));
    var endAge = improvedRate < 0.80 ? 102
      : improvedRate < 0.85 ? 98
      : improvedRate < 0.90 ? 94
      : improvedRate < 0.95 ? 90
      : improvedRate < 1.00 ? 86
      : 80;
    var effectiveEnd = Math.max(startAge + 12, endAge);
    var declineDuration = effectiveEnd - (startAge + riseDuration);
    var peakHealth = ceiling;
    // the engine's floor of 30 can sit above today's point for an older, faster ager, where its loop stops before
    // its first point; the new path always starts at today's point
    var floorHealth = Math.min(startHealth, Math.max(30, peakHealth * 0.35));
    var points = [];
    for (var age = startAge; age <= effectiveEnd; age += 0.5) {
      var yearsFromNow = age - startAge;
      var health;
      if (yearsFromNow <= riseDuration) {
        var riseProgress = yearsFromNow / riseDuration;
        var sineFactor = Math.sin(riseProgress * Math.PI / 2);
        health = startHealth + (peakHealth - startHealth) * sineFactor;
      } else {
        var declineYears = yearsFromNow - riseDuration;
        var declineProgress = Math.min(1, declineYears / declineDuration);
        var declineCurve = Math.pow(declineProgress, 1.9);
        health = peakHealth - (peakHealth - floorHealth) * declineCurve;
      }
      if (health < floorHealth) break;
      points.push({ age: age, health: health });
    }
    return { points: points, peakHealth: peakHealth, endAge: effectiveEnd, improvedRate: improvedRate };
  }

  // generatePessimistic (:110-136) aimed at `target`; its shape is keyed to the worse pace already. Same floor rule.
  function generatePessimistic(startAge, startHealth, currentRate, target) {
    var worsenedRate = Math.min(1.65, target);
    var endAge = worsenedRate >= 1.50 ? 62
      : worsenedRate >= 1.35 ? 67
      : worsenedRate >= 1.20 ? 72
      : worsenedRate >= 1.10 ? 76
      : worsenedRate >= 1.00 ? 80
      : 85;
    var effectiveEnd = Math.max(startAge + 10, endAge);
    var remainingYears = effectiveEnd - startAge;
    var floorHealth = Math.min(startHealth, 3);
    var declineExp = worsenedRate >= 1.30 ? 1.4
      : worsenedRate >= 1.10 ? 1.5
      : 1.6;
    var points = [];
    for (var age = startAge; age <= effectiveEnd; age += 0.5) {
      var yearsFromNow = age - startAge;
      var progress = yearsFromNow / remainingYears;
      if (progress > 1.0) break;
      var declineCurve = Math.pow(progress, declineExp);
      var healthRange = startHealth - floorHealth;
      var health = startHealth - (healthRange * declineCurve);
      if (health < floorHealth) break;
      points.push({ age: age, health: Math.max(floorHealth, health) });
    }
    return { points: points, endAge: effectiveEnd, worsenedRate: worsenedRate };
  }

  // The engine's own today point (render(), :223): where it has no number, it draws the dot at 50.
  function todayHealth(E, chronoAge, rate0) { return E.interpolateHealthForRate(chronoAge, rate0) || 50; }

  // The new path for the slider's pace: null at today's own pace (the panel's "Same as today's path"), else the
  // engine's line for a slower or a faster pace, from the engine's own today point (render(), :223).
  function points(chronoAge, rate0, target) {
    var E = root.HDLTrajectoryChart;
    if (!E || !isFinite(chronoAge) || !isFinite(rate0) || !isFinite(target) || Math.abs(target - rate0) < 0.005) return null;
    var startHealth = todayHealth(E, chronoAge, rate0);
    return (target < rate0 ? generateOptimistic : generatePessimistic)(chronoAge, startHealth, rate0, target).points;
  }

  // Plan 44: how fast today's blue line is falling at the dot, in points a year (never below 0: under 28 it still
  // rises); null where the engine has no number for today or half a year ago.
  function blueFall(E, chronoAge, rate0) {
    var now = E.interpolateHealthForRate(chronoAge, rate0), before = E.interpolateHealthForRate(chronoAge - 0.5, rate0);
    return now === null || before === null ? null : Math.max(0, (before - now) / 0.5);
  }

  // Plan 43, plan 44: a path at `pace` with `years` left, as one arc from today's point to the floor at today's age +
  // years. It leaves the point falling s a year, the blue line's fall x pace / rate0 (never more than h0 / years, so it
  // never rises; with no blue fall to read, h0 / years), then bends with BEND: h0 - s t - (h0 - s years)(t / years)^BEND
  // every half year, then one last point at the end, cut at the chart's edge.
  // null without the engine, for a number that is missing, under half a year, or at the chart's edge.
  function arc(chronoAge, rate0, years, pace) {
    var E = root.HDLTrajectoryChart;
    if (unusable(E, chronoAge, rate0, years, pace)) return null;
    var h0 = todayHealth(E, chronoAge, rate0);
    var sb = blueFall(E, chronoAge, rate0), s = sb === null ? h0 / years : Math.min(sb * pace / rate0, h0 / years);
    return walk(chronoAge, years, function (age) { var t = age - chronoAge; return { age: age, health: h0 - s * t - (h0 - s * years) * Math.pow(t / years, BEND) }; });
  }
  var unusable = function (E, chronoAge, rate0, years, pace) { return !E || !isFinite(chronoAge) || !isFinite(rate0) || !isFinite(years) || !isFinite(pace) || years < 0.5 || chronoAge >= TRAJ.maxAge; };
  // every half year from today, then one last point at the end, cut at the chart's edge
  function walk(chronoAge, years, at) {
    var end = Math.min(TRAJ.maxAge, chronoAge + years), pts = [];
    for (var i = 0; chronoAge + i * 0.5 < end; i++) pts.push(at(chronoAge + i * 0.5));
    pts.push(at(end));
    return pts;
  }

  // Plan 54 (Matthew's call, 12-06 22:22: "that little bump here, but only above the level the person is"; "it doesn't
  // touch the bottom"): a better pace as arc() plus the engine's rise. The rise A and its share come from lift(); the
  // line ends at min(30, h0 / 2) x share (the engine's floor of 30, never above half of today's level). Its start falls
  // less the larger the move (x (1 - share)), so the rise shows; at the smallest move it is arc()'s own. The rise peaks
  // on a sine after Tr years (the engine's 3 to 8, at most half the path) and fades out with the engine's power 1.9.
  function bump(chronoAge, rate0, years, pace) {
    var E = root.HDLTrajectoryChart;
    if (!(pace < rate0)) return arc(chronoAge, rate0, years, pace);
    if (unusable(E, chronoAge, rate0, years, pace)) return null;
    var h0 = todayHealth(E, chronoAge, rate0), L = lift(h0, rate0, pace), A = L.ceiling - h0;
    var floor = Math.min(30, h0 / 2) * L.share, Tr = Math.min(8, Math.max(3, A * 0.5), years / 2), most = (h0 - floor) / years;
    var sb = blueFall(E, chronoAge, rate0), s = (sb === null ? most : Math.min(sb * pace / rate0, most)) * (1 - L.share);
    return walk(chronoAge, years, function (age) {
      var t = age - chronoAge, base = h0 - s * t - (h0 - floor - s * years) * Math.pow(t / years, BEND);
      var hump = t <= Tr ? A * Math.sin(Math.PI * t / (2 * Tr)) : A * (1 - Math.pow((t - Tr) / (years - Tr), 1.9));
      return { age: age, health: Math.min(95, base + hump) };
    });
  }

  // sx and sy (:163-164): a point's place in the engine's plot box; the line and its label (plan 42) both use it.
  function xy(pt) { return { x: TRAJ.left + pt.age / TRAJ.maxAge * TRAJ.w, y: TRAJ.top + TRAJ.h - pt.health / 100 * TRAJ.h }; }

  // makePath (:166-174) in the engine's plot box: the same "Mx,y Lx,y" to one decimal.
  function pathD(pts) {
    var d = '';
    for (var i = 0; pts && i < pts.length; i++) {
      var p = xy(pts[i]);
      d += (d ? ' L' : 'M') + p.x.toFixed(1) + ',' + p.y.toFixed(1);
    }
    return d;
  }

  // Moves `path` from one point list to the next, a frame at a time over MS. Both lists sit on the same half-year
  // ages from today, so they blend point by point; the shorter one waits at its last point, so a tail retracts or
  // grows. A move that lands mid-way starts from where the line is (no queue). null is no line: it folds into, or
  // grows out of, today's point, where every list starts. Reduced motion, or no frames: d at once.
  function tween(path, from, to) {
    var run = running.get(path);
    if (run) {
      root.cancelAnimationFrame(run.id);
      running.delete(path);
      from = run.now;
    }
    var end = pathD(to);
    var still = !root.requestAnimationFrame || (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (still || (!from && !to)) { path.setAttribute('d', end); return; }
    var a = from || [to[0]], b = to || [from[0]];
    var n = Math.max(a.length, b.length), t0 = null;
    var state = { id: 0, now: a };
    function frame(ts) {
      if (t0 === null) t0 = ts;
      var t = Math.min(1, (ts - t0) / MS);
      if (t >= 1) { running.delete(path); path.setAttribute('d', end); return; }
      // the engine's own rise curve (:96) as the easing
      var e = Math.sin(t * Math.PI / 2), pts = [];
      for (var i = 0; i < n; i++) {
        var p = a[Math.min(i, a.length - 1)], q = b[Math.min(i, b.length - 1)];
        pts.push({ age: p.age + (q.age - p.age) * e, health: p.health + (q.health - p.health) * e });
      }
      state.now = pts;
      path.setAttribute('d', pathD(pts));
      state.id = root.requestAnimationFrame(frame);
    }
    running.set(path, state);
    state.id = root.requestAnimationFrame(frame);
  }

  root.HDLV2HealthspanTimelineTraj = { TRAJ: TRAJ, generateOptimistic: generateOptimistic, generatePessimistic: generatePessimistic, points: points, arc: arc, bump: bump, xy: xy, pathD: pathD, tween: tween };
})(window);
