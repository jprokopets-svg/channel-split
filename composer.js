/*
 * composer.js
 * -----------
 * Interactive scenario composer for After Displacement.
 *
 * Depends on globals defined in the inline script in index.html:
 *   PATHWAY_DATA, PATHWAY_KEYS, PATHWAY_LABELS, PATHWAY_SHORT_LABELS, PATHWAY_CSS, pct, pctNum
 *
 * Adds a DOMContentLoaded listener that builds the composer UI and wires up all
 * interactions. The rest of the page (Phase 1 template cards, aggregate section)
 * is untouched.
 */

"use strict";

// ---------------------------------------------------------------------------
// Template key mapping
// The composer uses short keys (a, b, c, d) internally for brevity.
// These map to the full keys used in PATHWAY_DATA.
// ---------------------------------------------------------------------------

var COMPOSER_TEMPLATE_KEYS = ['a', 'b', 'c', 'd'];

var FULL_KEY = {
  a: 'template_a_china_shock',
  b: 'template_b_automation',
  c: 'template_c_agriculture',
  d: 'template_d_offshoring'
};

// ---------------------------------------------------------------------------
// Preset definitions
// Each preset sets which templates are checked and the raw slider value for each.
// ---------------------------------------------------------------------------

var COMPOSER_PRESETS = {
  // ---- Core scenarios ----
  modern_only: {
    group: 'main',
    label: 'Modern shocks only',
    checked: { a: true,  b: true,  c: false, d: true  },
    sliders: { a: 33,    b: 33,    c: 0,     d: 33    }
  },
  cognitive: {
    group: 'main',
    label: 'Cognitive task focus',
    checked: { a: false, b: true,  c: false, d: true  },
    sliders: { a: 0,     b: 60,    c: 0,     d: 40    }
  },
  manufacturing: {
    group: 'main',
    label: 'Manufacturing analog',
    checked: { a: true,  b: true,  c: false, d: false },
    sliders: { a: 60,    b: 40,    c: 0,     d: 0     }
  },
  equal: {
    group: 'main',
    label: 'All four equal',
    checked: { a: true,  b: true,  c: true,  d: true  },
    sliders: { a: 25,    b: 25,    c: 25,    d: 25    }
  },

  // ---- Bounding cases ----
  // Pessimistic: China Shock (highest exit rate, 43%) weighted heavily.
  // Represents the scenario most damaging to displaced workers.
  pessimistic_bound: {
    group: 'bound',
    label: 'Pessimistic bound',
    checked: { a: true,  b: true,  c: false, d: true  },
    sliders: { a: 70,    b: 15,    c: 0,     d: 15    }
  },
  // Optimistic: Agricultural Mechanization weighted heavily.
  // Lower exit rate (20%) and more reemployment — but driven by the Great Migration
  // and a growing manufacturing sector that no longer exists at scale.
  // Use with caution as an AI analog; see the agriculture caveat.
  optimistic_bound: {
    group: 'bound',
    label: 'Optimistic bound',
    checked: { a: true,  b: true,  c: true,  d: true  },
    sliders: { a: 10,    b: 10,    c: 70,    d: 10    }
  }
};

// Main scenario presets (primary row in the UI)
var PRESET_DISPLAY_ORDER = ['modern_only', 'cognitive', 'manufacturing', 'equal'];

// Bounding case presets (separate row with explanatory note)
var PRESET_BOUND_ORDER = ['pessimistic_bound', 'optimistic_bound'];

// ---------------------------------------------------------------------------
// buildPresetButton — shared button factory used for both preset groups
// ---------------------------------------------------------------------------

function buildPresetButton(presetKey) {
  var preset = COMPOSER_PRESETS[presetKey];

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'preset-btn';

  // Bounding case buttons get an extra class for visual distinction
  if (preset.group === 'bound') {
    btn.classList.add('preset-btn--bound');
  }

  btn.dataset.preset = presetKey;
  btn.textContent = preset.label;

  if (presetKey === composerState.activePreset) {
    btn.classList.add('preset-btn--active');
  }

  btn.addEventListener('click', function() {
    applyPreset(presetKey);
  });

  return btn;
}

// ---------------------------------------------------------------------------
// toggleCustomize — open/close the collapsible customize-weights panel
// ---------------------------------------------------------------------------

function toggleCustomize() {
  var panel  = document.getElementById('customize-panel');
  var toggle = document.querySelector('.customize-toggle');
  var arrow  = toggle.querySelector('.customize-toggle-arrow');
  var isOpen = panel.classList.contains('customize-panel--open');

  if (isOpen) {
    panel.classList.remove('customize-panel--open');
    toggle.setAttribute('aria-expanded', 'false');
    arrow.textContent = '\u25b8'; // ▸
  } else {
    panel.classList.add('customize-panel--open');
    toggle.setAttribute('aria-expanded', 'true');
    arrow.textContent = '\u25be'; // ▾
  }
}

// ---------------------------------------------------------------------------
// Composer change listeners
// Other scripts (e.g. county.js) can register callbacks here to be notified
// every time the composer output changes. Use onComposerChange(fn) to register.
// ---------------------------------------------------------------------------

var composerChangeListeners = [];

// Register a function to be called after every composer re-render.
// The callback receives no arguments — it should read composerState directly.
function onComposerChange(callback) {
  composerChangeListeners.push(callback);
}

// ---------------------------------------------------------------------------
// Composer state — single source of truth for the interactive UI
// ---------------------------------------------------------------------------

var composerState = {
  // Which templates are included in the scenario
  checked: { a: true, b: true, c: true, d: true },
  // Raw slider values (0-100); displayed percentage is normalized from these
  sliders: { a: 25, b: 25, c: 25, d: 25 },
  // Active preset key, or 'custom' when user has manually changed something
  activePreset: 'equal'
};

// ---------------------------------------------------------------------------
// Weight computation
// ---------------------------------------------------------------------------

// Returns normalized weights (0.0 to 1.0) for each short key.
// Unchecked templates get 0 regardless of slider value.
// All checked template weights sum to 1.0.
function getNormalizedWeights() {
  // Sum raw slider values for checked templates only
  var totalRaw = 0;
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    if (composerState.checked[k]) {
      totalRaw += composerState.sliders[k];
    }
  });

  var weights = {};
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    if (composerState.checked[k] && totalRaw > 0) {
      weights[k] = composerState.sliders[k] / totalRaw;
    } else {
      weights[k] = 0;
    }
  });
  return weights;
}

// How many templates are currently checked?
function countChecked() {
  var n = 0;
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    if (composerState.checked[k]) { n++; }
  });
  return n;
}

// Is Template C (agriculture) the only checked template?
function isOnlyAgricultureSelected() {
  return composerState.checked.c === true
      && composerState.checked.a === false
      && composerState.checked.b === false
      && composerState.checked.d === false;
}

// ---------------------------------------------------------------------------
// Result computation
// ---------------------------------------------------------------------------

// Computes weighted pathway results from current state.
// Returns an object keyed by pathway key, or null if nothing is checked.
//
// For each pathway:
//   point = weighted average of point estimates across checked templates
//   low   = weighted average of low-end estimates
//   high  = weighted average of high-end estimates
//   contributions = array of { name, weight } for display
//
// Using weighted averages (not min/max) for low and high so the range
// scales proportionally to the template mix chosen.
function computeResults() {
  if (countChecked() === 0) { return null; }

  var weights = getNormalizedWeights();
  var results = {};

  PATHWAY_KEYS.forEach(function(pathwayKey) {
    var weightedPoint = 0;
    var weightedLow   = 0;
    var weightedHigh  = 0;
    var contributions = [];

    COMPOSER_TEMPLATE_KEYS.forEach(function(shortKey) {
      if (!composerState.checked[shortKey]) { return; }

      var fullKey = FULL_KEY[shortKey];
      var entry   = PATHWAY_DATA[fullKey].pathways[pathwayKey];
      var w       = weights[shortKey];

      weightedPoint += w * entry.point;
      weightedLow   += w * entry.low;
      weightedHigh  += w * entry.high;

      contributions.push({
        name:   PATHWAY_DATA[fullKey].name,
        weight: w
      });
    });

    results[pathwayKey] = {
      point:         weightedPoint,
      low:           weightedLow,
      high:          weightedHigh,
      contributions: contributions
    };
  });

  return results;
}

// ---------------------------------------------------------------------------
// Build the static scaffold for the composer section.
// Called once on init. JS then populates dynamic child elements.
// ---------------------------------------------------------------------------

function buildComposerShell() {
  var section = document.getElementById('composer');

  // Framing sentence
  var framing = document.createElement('p');
  framing.className = 'composer-framing';
  framing.textContent = 'Select which historical analogs you think apply to AI displacement.'
                      + ' Adjust weights if some feel more relevant than others.';
  section.appendChild(framing);

  // ---- Main scenarios group ----
  var mainGroup = document.createElement('div');
  mainGroup.className = 'presets-group';

  var mainLabel = document.createElement('span');
  mainLabel.className = 'presets-group-label';
  mainLabel.textContent = 'Scenarios:';
  mainGroup.appendChild(mainLabel);

  var mainButtons = document.createElement('div');
  mainButtons.className = 'presets-buttons';

  PRESET_DISPLAY_ORDER.forEach(function(presetKey) {
    mainButtons.appendChild(buildPresetButton(presetKey));
  });

  mainGroup.appendChild(mainButtons);
  section.appendChild(mainGroup);

  // ---- Bounding cases group ----
  var boundsGroup = document.createElement('div');
  boundsGroup.className = 'presets-group presets-group--bounds';

  var boundsLabel = document.createElement('span');
  boundsLabel.className = 'presets-group-label';
  boundsLabel.textContent = 'Bounding cases:';
  boundsGroup.appendChild(boundsLabel);

  var boundsButtons = document.createElement('div');
  boundsButtons.className = 'presets-buttons';

  PRESET_BOUND_ORDER.forEach(function(presetKey) {
    boundsButtons.appendChild(buildPresetButton(presetKey));
  });

  boundsGroup.appendChild(boundsButtons);

  // Explanatory note for bounding cases
  var boundsNote = document.createElement('p');
  boundsNote.className = 'bounds-note';
  boundsNote.textContent = 'These show what the data would look like under heavily pessimistic or'
    + ' optimistic assumptions. The truth is likely somewhere between.';
  boundsGroup.appendChild(boundsNote);

  section.appendChild(boundsGroup);

  // ---- Collapsible customize section ----
  var customizeWrap = document.createElement('div');
  customizeWrap.className = 'customize-wrap';

  var customizeToggle = document.createElement('button');
  customizeToggle.type = 'button';
  customizeToggle.className = 'customize-toggle';
  customizeToggle.setAttribute('aria-expanded', 'false');
  customizeToggle.setAttribute('aria-controls', 'customize-panel');
  customizeToggle.addEventListener('click', toggleCustomize);

  var toggleArrow = document.createElement('span');
  toggleArrow.className = 'customize-toggle-arrow';
  toggleArrow.setAttribute('aria-hidden', 'true');
  toggleArrow.textContent = '\u25b8'; // ▸ right-pointing triangle (closed state)

  customizeToggle.appendChild(toggleArrow);
  customizeToggle.appendChild(document.createTextNode('\u00a0Customize weights'));
  customizeWrap.appendChild(customizeToggle);

  // Panel is hidden by default; toggleCustomize() adds customize-panel--open
  var customizePanel = document.createElement('div');
  customizePanel.className = 'customize-panel';
  customizePanel.id = 'customize-panel';

  // Template selectors live inside the panel (populated by buildTemplateSelectors)
  var selectorsEl = document.createElement('div');
  selectorsEl.className = 'template-selectors';
  selectorsEl.id = 'template-selectors';
  customizePanel.appendChild(selectorsEl);

  customizeWrap.appendChild(customizePanel);
  section.appendChild(customizeWrap);

  // ---- Output container (populated by renderOutput) ----
  var outputEl = document.createElement('div');
  outputEl.className = 'composer-output';
  outputEl.id = 'composer-output';
  section.appendChild(outputEl);

  // ---- Static incompleteness note below the output ----
  // This note is always visible and not re-rendered on state changes.
  var incompleteNote = document.createElement('p');
  incompleteNote.className = 'incompleteness-note';
  incompleteNote.textContent = 'This composer covers four historical analogs. It does not include'
    + ' scenarios involving retraining programs, wage subsidies, or policy interventions.'
    + ' Outcomes under active policy support could differ substantially.';
  section.appendChild(incompleteNote);
}

// ---------------------------------------------------------------------------
// Build the four template selector rows (checkbox + name + slider).
// ---------------------------------------------------------------------------

function buildTemplateSelectors() {
  var container = document.getElementById('template-selectors');
  container.innerHTML = '';

  COMPOSER_TEMPLATE_KEYS.forEach(function(shortKey) {
    var fullKey  = FULL_KEY[shortKey];
    var data     = PATHWAY_DATA[fullKey];
    var isChecked = composerState.checked[shortKey];

    // Outer row
    var row = document.createElement('div');
    row.className = 'selector-row';
    if (data.isAgriculture) {
      row.classList.add('selector-row--agriculture');
    }
    row.id = 'selector-row-' + shortKey;

    // ---- Top line: checkbox + name + period + link ----
    var topLine = document.createElement('div');
    topLine.className = 'selector-top-line';

    var checkLabel = document.createElement('label');
    checkLabel.className = 'selector-check-label';
    checkLabel.setAttribute('for', 'checkbox-' + shortKey);

    var checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.id = 'checkbox-' + shortKey;
    checkbox.checked = isChecked;
    checkbox.addEventListener('change', function() {
      handleCheckboxChange(shortKey, this.checked);
    });

    var nameSpan = document.createElement('span');
    nameSpan.className = 'selector-name';
    nameSpan.textContent = data.name;

    var periodSpan = document.createElement('span');
    periodSpan.className = 'selector-period';
    periodSpan.textContent = data.period;

    checkLabel.appendChild(checkbox);
    checkLabel.appendChild(nameSpan);
    checkLabel.appendChild(periodSpan);

    // Agriculture gets an extra tag
    if (data.isAgriculture) {
      var agriTag = document.createElement('span');
      agriTag.className = 'selector-agri-tag';
      agriTag.textContent = '50-yr shift';
      checkLabel.appendChild(agriTag);
    }

    topLine.appendChild(checkLabel);

    // Link to the full data card below the fold
    var cardLink = document.createElement('a');
    cardLink.className = 'selector-card-link';
    cardLink.href = '#card-' + fullKey;
    cardLink.textContent = 'see data \u2193';
    cardLink.setAttribute('aria-label', 'Jump to full data card for ' + data.name);
    topLine.appendChild(cardLink);

    row.appendChild(topLine);

    // ---- Slider line: range input + normalized weight display ----
    var sliderWrap = document.createElement('div');
    sliderWrap.className = 'slider-wrap';
    sliderWrap.id = 'slider-wrap-' + shortKey;
    if (!isChecked) {
      sliderWrap.classList.add('slider-wrap--hidden');
    }

    var sliderLabel = document.createElement('span');
    sliderLabel.className = 'slider-label';
    sliderLabel.textContent = 'Weight';

    var slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '1';
    slider.max = '100';
    slider.value = composerState.sliders[shortKey] || 25;
    slider.className = 'weight-slider';
    slider.id = 'slider-' + shortKey;
    slider.setAttribute('aria-label', 'Relative weight for ' + data.name);
    slider.addEventListener('input', function() {
      handleSliderChange(shortKey, parseInt(this.value, 10));
    });

    var weightDisplay = document.createElement('span');
    weightDisplay.className = 'weight-display';
    weightDisplay.id = 'weight-display-' + shortKey;
    // Text content set by updateWeightDisplays()

    sliderWrap.appendChild(sliderLabel);
    sliderWrap.appendChild(slider);
    sliderWrap.appendChild(weightDisplay);
    row.appendChild(sliderWrap);

    container.appendChild(row);
  });

  // Set initial weight display values
  updateWeightDisplays();
}

// ---------------------------------------------------------------------------
// Update the normalized weight percentage shown next to each slider.
// Called after any state change.
// ---------------------------------------------------------------------------

function updateWeightDisplays() {
  var weights = getNormalizedWeights();

  COMPOSER_TEMPLATE_KEYS.forEach(function(shortKey) {
    var displayEl = document.getElementById('weight-display-' + shortKey);
    var sliderEl  = document.getElementById('slider-' + shortKey);

    if (!displayEl) { return; }

    if (!composerState.checked[shortKey]) {
      displayEl.textContent = '';
      return;
    }

    var normalizedPct = Math.round(weights[shortKey] * 100);
    displayEl.textContent = normalizedPct + '%';

    // Keep slider thumb position in sync with state
    if (sliderEl) {
      sliderEl.value = composerState.sliders[shortKey];
    }
  });
}

// ---------------------------------------------------------------------------
// Render the output section.
// Clears and rebuilds the #composer-output div on every state change.
// ---------------------------------------------------------------------------

function renderOutput() {
  // Always notify change listeners after render, even on the early-return path.
  // We achieve this by running the actual render in a helper and calling
  // listeners unconditionally afterward.
  _renderOutputInternal();
  composerChangeListeners.forEach(function(cb) {
    try { cb(); } catch (e) { /* don't let a county.js error break the composer */ }
  });
}

// Internal render logic. Called only from renderOutput().
function _renderOutputInternal() {
  var container = document.getElementById('composer-output');
  container.innerHTML = '';

  // ---- Edge case: no templates selected ----
  if (countChecked() === 0) {
    var emptyMsg = document.createElement('div');
    emptyMsg.className = 'output-empty';
    emptyMsg.textContent = 'Select at least one template to see results.';
    container.appendChild(emptyMsg);
    return;
  }

  // ---- Warning: agriculture only ----
  if (isOnlyAgricultureSelected()) {
    var agriWarning = document.createElement('div');
    agriWarning.className = 'output-warning';
    agriWarning.innerHTML = '<strong>Caution:</strong> Agricultural mechanization is a 50-year '
      + 'demographic shift, not directly comparable to modern labor shocks. The dominant channel '
      + '(38% relocation) reflects the Great Migration and rural-urban movement \u2014 a pattern '
      + 'unlikely to repeat in AI-era displacement. Results below are shown for reference only.';
    container.appendChild(agriWarning);
    // Fall through — still show the numbers
  }

  var weights  = getNormalizedWeights();
  var results  = computeResults();
  var totalPoint = 0;

  // ---- Output header ----
  var header = document.createElement('div');
  header.className = 'output-header';

  var heading = document.createElement('p');
  heading.className = 'output-heading';
  heading.textContent = 'Historical analog estimate, not a prediction.';
  header.appendChild(heading);

  // Active template weight summary line
  var activeParts = [];
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    if (!composerState.checked[k]) { return; }
    var name   = PATHWAY_DATA[FULL_KEY[k]].name;
    var wPct   = Math.round(weights[k] * 100);
    activeParts.push(name + '\u00a0' + wPct + '%');
  });

  var summaryLine = document.createElement('p');
  summaryLine.className = 'output-summary-line';
  summaryLine.textContent = activeParts.join(' \u00b7 ');
  header.appendChild(summaryLine);

  container.appendChild(header);

  // ---- Pathway rows ----
  var pathwaysDiv = document.createElement('div');
  pathwaysDiv.className = 'output-pathways';

  // Legend row: explains the two visual layers (solid point bar vs. range band)
  var legendRow = document.createElement('div');
  legendRow.className = 'output-legend-row';

  var solidSwatch = document.createElement('span');
  solidSwatch.className = 'legend-solid-swatch';
  solidSwatch.setAttribute('aria-hidden', 'true');

  var solidText = document.createElement('span');
  solidText.textContent = 'Weighted point estimate';

  var bandSwatch = document.createElement('span');
  bandSwatch.className = 'legend-band-swatch';
  bandSwatch.setAttribute('aria-hidden', 'true');

  var bandText = document.createElement('span');
  bandText.textContent = 'Min\u2013max across selected templates\u2019 published ranges';

  legendRow.appendChild(solidSwatch);
  legendRow.appendChild(solidText);
  legendRow.appendChild(bandSwatch);
  legendRow.appendChild(bandText);
  pathwaysDiv.appendChild(legendRow);

  PATHWAY_KEYS.forEach(function(pathwayKey) {
    var result  = results[pathwayKey];
    var cssKey  = PATHWAY_CSS[pathwayKey];
    totalPoint += result.point;

    var row = document.createElement('div');
    row.className = 'output-pathway-row';

    // -- Label column --
    var labelEl = document.createElement('div');
    labelEl.className = 'output-pathway-label';

    var dot = document.createElement('span');
    dot.className = 'pathway-dot pathway-dot--' + cssKey;
    dot.setAttribute('aria-hidden', 'true');

    var nameSpan = document.createElement('span');
    nameSpan.textContent = PATHWAY_LABELS[pathwayKey];

    labelEl.appendChild(dot);
    labelEl.appendChild(nameSpan);
    row.appendChild(labelEl);

    // -- Bar + readout column --
    var barArea = document.createElement('div');
    barArea.className = 'output-bar-area';

    // Track (background, 100% wide representing 0-100% of workers)
    var track = document.createElement('div');
    track.className = 'output-track';

    // Range band: from low% to high% — min-max across selected templates' published ranges
    var rangeBand = document.createElement('div');
    rangeBand.className = 'output-range-band output-range-band--' + cssKey;
    rangeBand.style.left  = (result.low  * 100).toFixed(1) + '%';
    rangeBand.style.width = ((result.high - result.low) * 100).toFixed(1) + '%';
    track.appendChild(rangeBand);

    // Point bar: from 0 to point% — shows best estimate
    var pointBar = document.createElement('div');
    pointBar.className = 'output-point-bar output-point-bar--' + cssKey;
    pointBar.style.width = (result.point * 100).toFixed(1) + '%';
    track.appendChild(pointBar);

    barArea.appendChild(track);

    // Numeric readout: "30% [20–50%]"
    var readout = document.createElement('div');
    readout.className = 'output-readout';

    var readoutPoint = document.createElement('span');
    readoutPoint.className = 'output-readout-point';
    readoutPoint.textContent = Math.round(result.point * 100) + '%';

    var readoutRange = document.createElement('span');
    readoutRange.className = 'output-readout-range';
    readoutRange.title = 'Min\u2013max across selected templates\u2019 published ranges';
    readoutRange.textContent = ' ['
      + Math.round(result.low  * 100) + '\u2013'
      + Math.round(result.high * 100) + '%]';

    readout.appendChild(readoutPoint);
    readout.appendChild(readoutRange);
    barArea.appendChild(readout);

    row.appendChild(barArea);

    // -- Contributing templates (small text below the bar) --
    var contribEl = document.createElement('div');
    contribEl.className = 'output-contrib';
    var contribParts = result.contributions.map(function(c) {
      return c.name + '\u00a0' + Math.round(c.weight * 100) + '%';
    });
    contribEl.textContent = contribParts.join(' \u00b7 ');
    row.appendChild(contribEl);

    pathwaysDiv.appendChild(row);
  });

  container.appendChild(pathwaysDiv);

  // ---- Total row ----
  var totalEl = document.createElement('div');
  var totalPct = Math.round(totalPoint * 100);
  var isInRange = (totalPct >= 90 && totalPct <= 110);
  totalEl.className = 'output-total output-total--' + (isInRange ? 'ok' : 'warn');
  totalEl.innerHTML = 'Total accounted for: <strong>' + totalPct + '%</strong>';
  if (!isInRange) {
    totalEl.innerHTML += ' <span class="total-warn-flag">'
      + '(outside expected 90\u2013110% \u2014 review template weights)'
      + '</span>';
  }
  container.appendChild(totalEl);

  // ---- Composition note + disclaimer ----
  var noteEl = document.createElement('div');
  noteEl.className = 'output-note';
  noteEl.innerHTML = '<p>These shares represent expected outcomes for displaced workers'
    + ' under your selected scenario, based on weighted historical analogs.</p>'
    + '<p class="output-disclaimer">These numbers represent what historical labor displacement'
    + ' looked like under your selected combination of analogs. They are not predictions of'
    + ' AI displacement specifically.</p>';
  container.appendChild(noteEl);
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

// Apply a named preset: update state, sync DOM, re-render.
function applyPreset(presetKey) {
  var preset = COMPOSER_PRESETS[presetKey];
  if (!preset) { return; }

  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    composerState.checked[k] = preset.checked[k];
    composerState.sliders[k] = preset.sliders[k];
  });
  composerState.activePreset = presetKey;

  // Sync checkboxes and slider visibility
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    var cb = document.getElementById('checkbox-' + k);
    if (cb) { cb.checked = composerState.checked[k]; }

    var sliderWrap = document.getElementById('slider-wrap-' + k);
    if (sliderWrap) {
      if (composerState.checked[k]) {
        sliderWrap.classList.remove('slider-wrap--hidden');
      } else {
        sliderWrap.classList.add('slider-wrap--hidden');
      }
    }
  });

  // Sync preset button active states
  document.querySelectorAll('.preset-btn[data-preset]').forEach(function(btn) {
    btn.classList.remove('preset-btn--active');
  });
  var activeBtn = document.querySelector('.preset-btn[data-preset="' + presetKey + '"]');
  if (activeBtn) { activeBtn.classList.add('preset-btn--active'); }

  updateWeightDisplays();
  renderOutput();
}

// Called when a checkbox is toggled.
function handleCheckboxChange(shortKey, isChecked) {
  composerState.checked[shortKey] = isChecked;

  // If checking a template that had a zero slider, reset to 25
  if (isChecked && composerState.sliders[shortKey] === 0) {
    composerState.sliders[shortKey] = 25;
  }

  // Show or hide the slider row
  var sliderWrap = document.getElementById('slider-wrap-' + shortKey);
  if (sliderWrap) {
    if (isChecked) {
      sliderWrap.classList.remove('slider-wrap--hidden');
    } else {
      sliderWrap.classList.add('slider-wrap--hidden');
    }
  }

  markCustom();
  updateWeightDisplays();
  renderOutput();
}

// Called when a slider value changes.
function handleSliderChange(shortKey, rawValue) {
  composerState.sliders[shortKey] = rawValue;
  markCustom();
  updateWeightDisplays();
  renderOutput();
}

// Clear active state from all preset buttons when the user manually changes weights.
function markCustom() {
  composerState.activePreset = 'custom';

  document.querySelectorAll('.preset-btn[data-preset]').forEach(function(btn) {
    btn.classList.remove('preset-btn--active');
  });
}

// ---------------------------------------------------------------------------
// Init — entry point called on DOMContentLoaded
// ---------------------------------------------------------------------------

function initComposer() {
  buildComposerShell();
  buildTemplateSelectors();
  renderOutput();
}

document.addEventListener('DOMContentLoaded', initComposer);
