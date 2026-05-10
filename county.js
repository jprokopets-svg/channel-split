/*
 * county.js
 * ----------
 * ZIP code → county lookup and pathway application for After Displacement.
 *
 * Depends on globals from index.html inline script:
 *   PATHWAY_DATA, PATHWAY_KEYS, PATHWAY_LABELS, PATHWAY_CSS, WAGE_IMPACTS,
 *   pct(), pctNum()
 *
 * Depends on globals from composer.js:
 *   composerState, computeResults(), getNormalizedWeights(), countChecked(),
 *   FULL_KEY, COMPOSER_TEMPLATE_KEYS, onComposerChange()
 *
 * Depends on globals from data files (loaded via <script> tags):
 *   COUNTY_DATA            — data/county_data.js
 *   COUNTY_OCCUPATIONS_DATA — data/county_occupations_data.js
 *   ZIP_TO_COUNTY          — data/zip_crosswalk.js
 */

"use strict";

// ---------------------------------------------------------------------------
// State — tracks which county is currently displayed
// ---------------------------------------------------------------------------

var countyLookupState = {
  currentFips:   null,  // 5-digit FIPS string, or null
  currentCounty: null,  // full county data object from COUNTY_DATA, or null
};

// ---------------------------------------------------------------------------
// Entry point — called on DOMContentLoaded
// ---------------------------------------------------------------------------

function initCountyLookup() {
  buildCountyShell();

  // Re-render the pathway section whenever the composer scenario changes.
  // onComposerChange is defined in composer.js and fires after every render.
  onComposerChange(function() {
    if (countyLookupState.currentCounty) {
      renderCountyPathways(countyLookupState.currentCounty);
    }
  });
}

// ---------------------------------------------------------------------------
// Build the static HTML shell for the county-lookup section.
// Dynamic content is injected into placeholder divs by the render functions.
// ---------------------------------------------------------------------------

function buildCountyShell() {
  var section = document.getElementById('county-lookup');

  // ---- ZIP search row ----
  var searchWrap = document.createElement('div');
  searchWrap.className = 'zip-search-wrap';

  var input = document.createElement('input');
  input.type = 'text';
  input.id = 'zip-input';
  input.className = 'zip-input';
  input.placeholder = 'Enter ZIP code (e.g. 10001)';
  input.maxLength = 5;
  // inputmode=numeric shows a number pad on mobile without stripping leading zeros
  input.setAttribute('inputmode', 'numeric');
  input.setAttribute('pattern', '[0-9]{5}');
  input.setAttribute('aria-label', 'ZIP code');
  input.setAttribute('autocomplete', 'postal-code');

  var btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'zip-submit';
  btn.className = 'zip-submit-btn';
  btn.textContent = 'Look up county';

  // Error / status message below the input row
  var errorEl = document.createElement('p');
  errorEl.className = 'zip-error';
  errorEl.id = 'zip-error';
  errorEl.setAttribute('role', 'alert');
  errorEl.setAttribute('aria-live', 'polite');

  searchWrap.appendChild(input);
  searchWrap.appendChild(btn);
  searchWrap.appendChild(errorEl);
  section.appendChild(searchWrap);

  // ---- County context card (hidden until lookup) ----
  var contextCard = document.createElement('div');
  contextCard.id = 'county-context';
  contextCard.className = 'county-context county-context--hidden';
  section.appendChild(contextCard);

  // ---- Pathway application (hidden until lookup) ----
  var pathwaysSection = document.createElement('div');
  pathwaysSection.id = 'county-pathways';
  pathwaysSection.className = 'county-pathways county-pathways--hidden';
  section.appendChild(pathwaysSection);

  // ---- Occupation detail (hidden until lookup) ----
  var occSection = document.createElement('div');
  occSection.id = 'county-occ-detail';
  occSection.className = 'county-occ-detail county-occ-detail--hidden';
  section.appendChild(occSection);

  // ---- Wire up events ----
  btn.addEventListener('click', function() {
    lookupZip(input.value.trim());
  });

  input.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') {
      lookupZip(input.value.trim());
    }
  });

  // Strip non-digits as the user types (preserves leading zeros)
  input.addEventListener('input', function() {
    var digits = this.value.replace(/[^0-9]/g, '');
    if (digits !== this.value) {
      this.value = digits;
    }
  });
}

// ---------------------------------------------------------------------------
// Look up a ZIP code. Validates input, resolves FIPS, triggers all renders.
// ---------------------------------------------------------------------------

function lookupZip(rawZip) {
  var errorEl = document.getElementById('zip-error');
  errorEl.textContent = '';

  // Pad to 5 digits so "601" correctly resolves to Puerto Rico ZIP "00601"
  var zip = String(rawZip).padStart(5, '0');

  if (!zip || zip.length !== 5 || !/^\d{5}$/.test(zip)) {
    errorEl.textContent = 'Please enter a valid 5-digit ZIP code.';
    return;
  }

  // Guard: data files loaded?
  if (typeof ZIP_TO_COUNTY === 'undefined' || typeof COUNTY_DATA === 'undefined') {
    errorEl.textContent = 'County data not loaded. Ensure the data/ directory is present.';
    return;
  }

  var fips = ZIP_TO_COUNTY[zip];
  if (!fips) {
    errorEl.textContent = 'ZIP code \u2018' + zip + '\u2019 was not found in the crosswalk. '
      + 'Try a nearby ZIP code, or check that it is a valid USPS ZIP.';
    return;
  }

  var county = COUNTY_DATA[fips];
  if (!county) {
    errorEl.textContent = 'County data not available for FIPS ' + fips + ' (ZIP ' + zip + '). '
      + 'This may be a very rural county or a US territory with limited data.';
    return;
  }

  countyLookupState.currentFips   = fips;
  countyLookupState.currentCounty = county;

  renderCountyContext(county);
  renderCountyPathways(county);
  renderCountyOccupations(county);

  // Smooth-scroll the county context card into view
  var card = document.getElementById('county-context');
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// ---------------------------------------------------------------------------
// Render the county context card.
// Shows: name/state, AI exposure, employment, income, govt floor.
// ---------------------------------------------------------------------------

function renderCountyContext(county) {
  var card = document.getElementById('county-context');
  card.className = 'county-context';  // unhide
  card.innerHTML = '';

  // ---- Header: name + state ----
  var header = document.createElement('div');
  header.className = 'county-header';

  var nameEl = document.createElement('h3');
  nameEl.className = 'county-name';
  nameEl.textContent = county.name + ', ' + county.state;
  header.appendChild(nameEl);

  var badges = document.createElement('div');
  badges.className = 'county-badges';

  var fipsBadge = document.createElement('span');
  fipsBadge.className = 'county-badge county-badge--fips';
  fipsBadge.textContent = 'FIPS\u00a0' + county.fips;
  badges.appendChild(fipsBadge);

  if (county.is_estimated) {
    var estBadge = document.createElement('span');
    estBadge.className = 'county-badge county-badge--estimated';
    estBadge.title = 'AI exposure estimated from industry composition; occupation-level data not available';
    estBadge.textContent = 'estimated score';
    badges.appendChild(estBadge);
  }

  header.appendChild(badges);
  card.appendChild(header);

  // ---- Stats grid ----
  var grid = document.createElement('div');
  grid.className = 'county-stats-grid';

  // AI exposure score + percentile
  addCountyStat(grid,
    'AI Exposure Score',
    pct(county.ai_exposure_score),
    county.exposure_percentile + 'th percentile nationally',
    'exposure'
  );

  // Exposed workers count
  addCountyStat(grid,
    'AI-Exposed Workers',
    formatNumber(county.exposed_employment),
    'of ' + formatNumber(county.total_employment) + ' total employed',
    'workers'
  );

  // Median household income (may be null for CT counties + USVI)
  if (county.median_household_income !== null) {
    addCountyStat(grid,
      'Median Household Income',
      formatDollars(county.median_household_income),
      'per capita: ' + formatDollars(county.per_capita_income),
      'income'
    );
  }

  // Government employment share (may be null for PR)
  if (county.govt_pct !== null) {
    addCountyStat(grid,
      'Government Employment',
      Math.round(county.govt_pct * 100) + '% of workers',
      'federal: ' + Math.round(county.federal_pct * 100) + '%',
      'govt'
    );
  }

  // Transfer payment dependency (may be null for PR)
  if (county.transfer_dependency_label !== null && county.transfer_pct !== null) {
    addCountyStat(grid,
      'Transfer Dependency',
      county.transfer_dependency_label,
      Math.round(county.transfer_pct * 100) + '% of households receive transfers',
      'transfer'
    );
  }

  card.appendChild(grid);

  // ---- Data availability note for limited-data counties ----
  if (county.median_household_income === null || county.govt_pct === null) {
    var noteEl = document.createElement('p');
    noteEl.className = 'county-data-gap-note';
    if (county.state === 'CT') {
      noteEl.textContent = 'Income and government floor data not available for Connecticut counties '
        + '(data gap in the underlying source). AI exposure score is not affected.';
    } else if (county.state === 'PR') {
      noteEl.textContent = 'Government employment and transfer payment data not available for Puerto Rico municipios. '
        + 'Income and AI exposure data are present.';
    } else {
      noteEl.textContent = 'Some data fields are not available for this county.';
    }
    card.appendChild(noteEl);
  }
}

// Helper: append a stat cell to the county stats grid.
function addCountyStat(grid, label, primary, secondary, cssKey) {
  var cell = document.createElement('div');
  cell.className = 'county-stat county-stat--' + cssKey;

  var labelEl = document.createElement('div');
  labelEl.className = 'county-stat-label';
  labelEl.textContent = label;

  var primaryEl = document.createElement('div');
  primaryEl.className = 'county-stat-primary';
  primaryEl.textContent = primary;

  var secondaryEl = document.createElement('div');
  secondaryEl.className = 'county-stat-secondary';
  secondaryEl.textContent = secondary;

  cell.appendChild(labelEl);
  cell.appendChild(primaryEl);
  cell.appendChild(secondaryEl);
  grid.appendChild(cell);
}

// ---------------------------------------------------------------------------
// Render the pathway application section.
// Called on initial lookup and whenever the composer scenario changes.
// ---------------------------------------------------------------------------

function renderCountyPathways(county) {
  var section = document.getElementById('county-pathways');
  section.className = 'county-pathways';  // unhide
  section.innerHTML = '';

  // ---- Section header ----
  var heading = document.createElement('h3');
  heading.className = 'county-section-heading';
  heading.textContent = 'Pathway Projection \u2014 ' + county.name;
  section.appendChild(heading);

  // Guard: no scenario selected
  if (typeof countChecked === 'function' && countChecked() === 0) {
    var noScenario = document.createElement('p');
    noScenario.className = 'county-no-scenario';
    noScenario.textContent = 'Select at least one template in the scenario composer above '
      + 'to see county-level projections.';
    section.appendChild(noScenario);
    return;
  }

  var pathwayResults = typeof computeResults === 'function' ? computeResults() : null;
  if (!pathwayResults) {
    var noScenario = document.createElement('p');
    noScenario.className = 'county-no-scenario';
    noScenario.textContent = 'Configure the scenario composer above first.';
    section.appendChild(noScenario);
    return;
  }

  var exposedWorkers = county.exposed_employment;
  var meanWage       = county.mean_wage_weighted;

  // ---- Framing ----
  var framing = document.createElement('p');
  framing.className = 'county-section-framing';

  // Build summary of current scenario weights
  var weights = getNormalizedWeights();
  var weightParts = [];
  COMPOSER_TEMPLATE_KEYS.forEach(function(k) {
    if (!composerState.checked[k]) { return; }
    weightParts.push(PATHWAY_DATA[FULL_KEY[k]].name + '\u00a0' + Math.round(weights[k] * 100) + '%');
  });

  framing.textContent = 'Applies scenario (' + weightParts.join(' \u00b7 ') + ') to '
    + formatNumber(exposedWorkers) + ' AI-exposed workers in this county. '
    + 'Historical analog — not a prediction.';
  section.appendChild(framing);

  // ---- Compute weighted wage impacts ----
  var wageImpacts = computeWeightedWageImpacts();

  // ---- Pathway rows ----
  var rowsDiv = document.createElement('div');
  rowsDiv.className = 'county-pathway-rows';

  PATHWAY_KEYS.forEach(function(pathwayKey) {
    var result  = pathwayResults[pathwayKey];
    var cssKey  = PATHWAY_CSS[pathwayKey];

    var row = document.createElement('div');
    row.className = 'county-pathway-row';

    // -- Label column: colored dot + pathway name --
    var labelCol = document.createElement('div');
    labelCol.className = 'cpw-label-col';

    var dot = document.createElement('span');
    dot.className = 'pathway-dot pathway-dot--' + cssKey;
    dot.setAttribute('aria-hidden', 'true');

    var nameEl = document.createElement('span');
    nameEl.className = 'cpw-name';
    nameEl.textContent = PATHWAY_LABELS[pathwayKey];

    labelCol.appendChild(dot);
    labelCol.appendChild(nameEl);
    row.appendChild(labelCol);

    // -- Worker count column: point estimate + range --
    var workerCol = document.createElement('div');
    workerCol.className = 'cpw-workers-col';

    var ptWorkers   = Math.round(exposedWorkers * result.point);
    var lowWorkers  = Math.round(exposedWorkers * result.low);
    var highWorkers = Math.round(exposedWorkers * result.high);

    var countPrimary = document.createElement('span');
    countPrimary.className = 'cpw-count-primary';
    countPrimary.textContent = formatNumber(ptWorkers) + ' workers';

    var countRange = document.createElement('span');
    countRange.className = 'cpw-count-range';
    countRange.title = 'Range from min\u2013max of selected templates\u2019 published ranges';
    countRange.textContent = ' [' + formatNumber(lowWorkers) + '\u2013' + formatNumber(highWorkers) + ']';

    var pctLine = document.createElement('div');
    pctLine.className = 'cpw-pct-line';
    pctLine.textContent = Math.round(result.point * 100) + '% of exposed workforce';

    workerCol.appendChild(countPrimary);
    workerCol.appendChild(countRange);
    workerCol.appendChild(pctLine);
    row.appendChild(workerCol);

    // -- Wage impact column --
    var wageCol = document.createElement('div');
    wageCol.className = 'cpw-wage-col';

    var wageImpact = wageImpacts[pathwayKey];

    if (pathwayKey === 'exit') {
      // Exit = labor force withdrawal, no wage
      var wageEl = document.createElement('div');
      wageEl.className = 'cpw-wage-exit';
      wageEl.textContent = 'Labor force exit';
      wageCol.appendChild(wageEl);

    } else if (wageImpact !== null && meanWage > 0) {
      // Show % change and dollar amount using county mean wage
      var changePct    = Math.round(Math.abs(wageImpact) * 100);
      var changeDollar = Math.round(meanWage * Math.abs(wageImpact));
      var sign         = wageImpact < 0 ? '\u2212' : '+';
      var dirClass     = wageImpact < 0 ? 'loss' : 'gain';

      var wageEl = document.createElement('div');
      wageEl.className = 'cpw-wage-change cpw-wage-change--' + dirClass;

      var wagePctSpan = document.createElement('span');
      wagePctSpan.className = 'cpw-wage-pct';
      wagePctSpan.textContent = sign + changePct + '% wages';

      var wageDollarSpan = document.createElement('span');
      wageDollarSpan.className = 'cpw-wage-dollar';
      wageDollarSpan.textContent = ' (' + sign + formatDollars(changeDollar) + '/yr)';

      wageEl.appendChild(wagePctSpan);
      wageEl.appendChild(wageDollarSpan);
      wageCol.appendChild(wageEl);

    } else if (pathwayKey === 'geographic_relocation') {
      // Relocation note
      var wageEl = document.createElement('div');
      wageEl.className = 'cpw-wage-note';
      wageEl.textContent = 'Move to new labor market';
      wageCol.appendChild(wageEl);
    }

    row.appendChild(wageCol);
    rowsDiv.appendChild(row);
  });

  section.appendChild(rowsDiv);

  // ---- Government program implications ----
  renderGovernmentImplications(section, county, pathwayResults);

  // ---- Sources note ----
  var sourcesNote = document.createElement('p');
  sourcesNote.className = 'county-sources-note';
  sourcesNote.textContent = 'Wage impact estimates are weighted averages of template-specific scarring rates '
    + '(ADH-Song 2014; Acemoglu & Restrepo 2020; Ebenstein et al. 2014) applied to the county mean wage of '
    + formatDollars(meanWage) + '. '
    + 'First-pass estimates. Order-of-magnitude uncertainty; ranges not shown here.';
  section.appendChild(sourcesNote);
}

// ---------------------------------------------------------------------------
// Compute weighted wage impact per pathway using current composer weights.
// Returns an object keyed by PATHWAY_KEY: decimal (e.g. -0.12) or null.
// null = no estimate available or not applicable.
// ---------------------------------------------------------------------------

function computeWeightedWageImpacts() {
  var result = {};

  PATHWAY_KEYS.forEach(function(pathwayKey) {
    result[pathwayKey] = null;
  });

  if (typeof WAGE_IMPACTS === 'undefined' || typeof getNormalizedWeights !== 'function') {
    return result;
  }

  var weights = getNormalizedWeights();

  PATHWAY_KEYS.forEach(function(pathwayKey) {
    var weightedSum  = 0;
    var totalWeight  = 0;

    COMPOSER_TEMPLATE_KEYS.forEach(function(shortKey) {
      var w = weights[shortKey];
      if (w <= 0) { return; }

      var fullKey       = FULL_KEY[shortKey];
      var templateImpact = WAGE_IMPACTS[fullKey];
      if (!templateImpact) { return; }

      var pathwayImpact = templateImpact[pathwayKey];
      if (!pathwayImpact || pathwayImpact.wage_change_pct === null) { return; }

      weightedSum  += w * pathwayImpact.wage_change_pct;
      totalWeight  += w;
    });

    if (totalWeight > 0) {
      result[pathwayKey] = weightedSum / totalWeight;
    }
  });

  return result;
}

// ---------------------------------------------------------------------------
// Render government program implications.
// Applies UI and SSDI uptake rates to the exit pathway worker count.
// ---------------------------------------------------------------------------

function renderGovernmentImplications(section, county, pathwayResults) {
  if (typeof WAGE_IMPACTS === 'undefined' || !WAGE_IMPACTS.government_programs) {
    return;
  }

  // Government program data is not available for PR counties
  if (county.state === 'PR' || county.govt_pct === null) {
    return;
  }

  var govtProg     = WAGE_IMPACTS.government_programs;
  var exitResult   = pathwayResults.exit;
  var exitWorkers  = Math.round(county.exposed_employment * exitResult.point);
  var exitWorkersH = Math.round(county.exposed_employment * exitResult.high);

  // UI: fraction of exit-channel workers who collect unemployment insurance
  var uiPt   = Math.round(exitWorkers  * govtProg.ui_uptake_rate.point);
  var uiLow  = Math.round(exitWorkers  * govtProg.ui_uptake_rate.low);
  var uiHigh = Math.round(exitWorkersH * govtProg.ui_uptake_rate.high);

  // SSDI: fraction of long-term exit workers who eventually apply for disability
  var ssdiPt   = Math.round(exitWorkers  * govtProg.ssdi_uptake_rate.point);
  var ssdiLow  = Math.round(exitWorkers  * govtProg.ssdi_uptake_rate.low);
  var ssdiHigh = Math.round(exitWorkersH * govtProg.ssdi_uptake_rate.high);

  var govtDiv = document.createElement('div');
  govtDiv.className = 'county-govt-implications';

  var govtHeading = document.createElement('h4');
  govtHeading.className = 'county-govt-heading';
  govtHeading.textContent = 'Government Program Implications';
  govtDiv.appendChild(govtHeading);

  // Baseline context: this county's existing transfer dependency
  var baselineEl = document.createElement('p');
  baselineEl.className = 'county-govt-baseline';
  baselineEl.textContent = county.name + ' has '
    + (county.transfer_dependency_label || 'unknown').toLowerCase()
    + ' transfer payment dependency ('
    + Math.round((county.transfer_pct || 0) * 100) + '% of households currently receive transfers). '
    + 'Projections below are additional burden on top of this baseline.';
  govtDiv.appendChild(baselineEl);

  // UI row
  govtDiv.appendChild(buildGovtRow(
    'Unemployment Insurance',
    formatNumber(uiPt) + ' workers',
    '[' + formatNumber(uiLow) + '\u2013' + formatNumber(uiHigh) + ']',
    Math.round(govtProg.ui_uptake_rate.point * 100) + '% UI take-up rate for involuntary job losers '
      + '(BLS Displaced Worker Survey 2004\u20132022)',
    'ui'
  ));

  // SSDI row
  govtDiv.appendChild(buildGovtRow(
    'SSDI Applications (long-term exit)',
    formatNumber(ssdiPt) + ' workers',
    '[' + formatNumber(ssdiLow) + '\u2013' + formatNumber(ssdiHigh) + ']',
    Math.round(govtProg.ssdi_uptake_rate.point * 100) + '% of exit workers out 2+ years '
      + '(Autor, Duggan & Gruber 2014; Pierce & Schott 2020)',
    'ssdi'
  ));

  // Disclaimer
  var disclaimer = document.createElement('p');
  disclaimer.className = 'county-govt-disclaimer';
  disclaimer.textContent = 'These are structural first-pass estimates. '
    + 'Actual take-up depends on state UI generosity, worker eligibility, age, and policy responses. '
    + 'Ranges reflect exit pathway uncertainty, not statistical confidence intervals.';
  govtDiv.appendChild(disclaimer);

  section.appendChild(govtDiv);
}

function buildGovtRow(label, primary, range, source, cssKey) {
  var row = document.createElement('div');
  row.className = 'county-govt-row county-govt-row--' + cssKey;

  var labelEl = document.createElement('div');
  labelEl.className = 'county-govt-label';
  labelEl.textContent = label;

  var numsEl = document.createElement('div');
  numsEl.className = 'county-govt-nums';

  var primarySpan = document.createElement('span');
  primarySpan.className = 'county-govt-primary';
  primarySpan.textContent = primary;

  var rangeSpan = document.createElement('span');
  rangeSpan.className = 'county-govt-range';
  rangeSpan.title = 'Range reflects exit pathway uncertainty';
  rangeSpan.textContent = '\u00a0' + range;

  numsEl.appendChild(primarySpan);
  numsEl.appendChild(rangeSpan);

  var sourceEl = document.createElement('div');
  sourceEl.className = 'county-govt-source';
  sourceEl.textContent = source;

  row.appendChild(labelEl);
  row.appendChild(numsEl);
  row.appendChild(sourceEl);
  return row;
}

// ---------------------------------------------------------------------------
// Render occupation breakdown table.
// Shows top-10 by exposed employment for MSA counties only.
// ---------------------------------------------------------------------------

function renderCountyOccupations(county) {
  var section = document.getElementById('county-occ-detail');
  section.className = 'county-occ-detail';  // unhide
  section.innerHTML = '';

  var heading = document.createElement('h3');
  heading.className = 'county-section-heading';
  heading.textContent = 'Occupation Breakdown';
  section.appendChild(heading);

  // Estimated counties: no occupation data
  if (county.is_estimated) {
    var noteEl = document.createElement('div');
    noteEl.className = 'county-occ-gap-note';
    noteEl.innerHTML = '<strong>Occupation breakdown not available.</strong> '
      + county.name + ' is outside any Metropolitan Statistical Area. '
      + 'AI exposure was estimated from NAICS industry composition rather than '
      + 'occupation-level employment data. '
      + 'The county exposure score above is still valid for pathway projections.';
    section.appendChild(noteEl);
    return;
  }

  // Check data loaded
  if (typeof COUNTY_OCCUPATIONS_DATA === 'undefined') {
    var noteEl = document.createElement('p');
    noteEl.className = 'county-occ-gap-note';
    noteEl.textContent = 'Occupation data file not loaded (county_occupations_data.js missing).';
    section.appendChild(noteEl);
    return;
  }

  var occupations = COUNTY_OCCUPATIONS_DATA[county.fips];

  if (!occupations || occupations.length === 0) {
    var noteEl = document.createElement('div');
    noteEl.className = 'county-occ-gap-note';
    noteEl.innerHTML = '<strong>No occupation data found.</strong> '
      + 'This county is classified as non-estimated but has no occupation rows in the database. '
      + 'This may indicate a data suppression issue in the BLS OEWS source.';
    section.appendChild(noteEl);
    return;
  }

  var framing = document.createElement('p');
  framing.className = 'county-section-framing';
  framing.textContent = 'Top ' + occupations.length + ' occupations by AI-exposed employment '
    + '(workers \u00d7 exposure score). AI exposure from Eloundou et al. 2024 GPT-4 \u03b2 measure.';
  section.appendChild(framing);

  // ---- Table ----
  var table = document.createElement('table');
  table.className = 'county-occ-table';

  var thead = document.createElement('thead');
  var headerRow = document.createElement('tr');
  var headers = [
    { text: 'Occupation', cls: 'cot-col-title' },
    { text: 'Workers',    cls: 'cot-col-emp' },
    { text: 'AI Exposure', cls: 'cot-col-exp' },
    { text: 'Mean Wage',  cls: 'cot-col-wage' },
    { text: '',           cls: 'cot-col-bar', aria: 'Exposure bar' },
  ];
  headers.forEach(function(h) {
    var th = document.createElement('th');
    th.className = h.cls;
    th.textContent = h.text;
    if (h.aria) { th.setAttribute('aria-label', h.aria); }
    headerRow.appendChild(th);
  });
  thead.appendChild(headerRow);
  table.appendChild(thead);

  var tbody = document.createElement('tbody');

  occupations.forEach(function(occ) {
    var tr = document.createElement('tr');

    // Title
    var tdTitle = document.createElement('td');
    tdTitle.className = 'cot-title';
    tdTitle.textContent = occ.title;

    // Employment
    var tdEmp = document.createElement('td');
    tdEmp.className = 'cot-emp';
    tdEmp.textContent = formatNumber(occ.emp);

    // AI exposure %
    var tdExp = document.createElement('td');
    tdExp.className = 'cot-exp';
    var expPct = Math.round(occ.exp * 100);
    var expClass = occ.exp >= 0.7 ? 'high' : (occ.exp >= 0.4 ? 'medium' : 'low');
    var expBadge = document.createElement('span');
    expBadge.className = 'cot-exp-badge cot-exp-badge--' + expClass;
    expBadge.textContent = expPct + '%';
    tdExp.appendChild(expBadge);

    // Mean wage (may be null — BLS suppresses variable-pay occupations)
    var tdWage = document.createElement('td');
    tdWage.className = 'cot-wage';
    tdWage.textContent = occ.wage ? formatDollars(occ.wage) : '\u2014';

    // Bar (exposure as horizontal fill)
    var tdBar = document.createElement('td');
    tdBar.className = 'cot-bar-cell';
    var track = document.createElement('div');
    track.className = 'cot-bar-track';
    var fill = document.createElement('div');
    fill.className = 'cot-bar-fill cot-bar-fill--' + expClass;
    fill.style.width = expPct + '%';
    fill.setAttribute('aria-hidden', 'true');
    track.appendChild(fill);
    tdBar.appendChild(track);

    tr.appendChild(tdTitle);
    tr.appendChild(tdEmp);
    tr.appendChild(tdExp);
    tr.appendChild(tdWage);
    tr.appendChild(tdBar);
    tbody.appendChild(tr);
  });

  table.appendChild(tbody);
  section.appendChild(table);
}

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function formatNumber(n) {
  if (n === null || n === undefined || isNaN(n)) { return '\u2014'; }
  return Math.round(n).toLocaleString('en-US');
}

function formatDollars(n) {
  if (!n || isNaN(n) || n <= 0) { return '\u2014'; }
  if (n >= 1000000) {
    return '$' + (n / 1000000).toFixed(1) + 'M';
  }
  if (n >= 100000) {
    return '$' + Math.round(n / 1000) + 'k';
  }
  return '$' + Math.round(n).toLocaleString('en-US');
}

// ---------------------------------------------------------------------------
// Init
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', initCountyLookup);
