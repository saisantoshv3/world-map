import * as d3 from 'd3';
import html2canvas from 'html2canvas';
import { createIcons, Globe, Download, Settings, Palette, Type, FileText, MousePointer2, Move, Undo, Trash2, Sun, Moon, Plus, Table } from 'lucide';

let stateData = [];
let filteredData = [];
let stateHistory = [];
let geoData = null;
let width = 800;
let height = 600;

const config = {
    scale: 200, // Slightly larger baseline for Natural Earth
    colorStops: [
        { offset: 0, color: "#eef2ff" },
        { offset: 100, color: "#4f46e5" }
    ],
    labelSize: 12, // GEMINI.md: 12px for names
    valueSize: 15, // GEMINI.md: 15px for values
    labelColor: "#1e293b",
    labelFont: "Times New Roman",
    labelAngle: 0,
    lineColor: "#64748b",
    showAllLabels: false,
    showSelectedOnly: false,
    showValues: true,
    showLines: true,
    valuePrefix: "",
    valueSuffix: "",
    showLegend: true,
    legendDirection: "horizontal",
    legendX: 50,
    legendY: 550,
    labelBold: false,
    labelItalic: false,
    valueBold: true,
    valueItalic: false,
    selectedState: null,
    titleX: 0,
    titleY: 20,
    titleSize: 2.5,
    mapX: 0,
    mapY: 0,
    borderThickness: 0.5,
    theme: 'light'
};

const palettes = [
    { name: "Indigo", stops: [{ offset: 0, color: "#eef2ff" }, { offset: 100, color: "#4f46e5" }] },
    { name: "Teal", stops: [{ offset: 0, color: "#f0fdfa" }, { offset: 100, color: "#0d9488" }] },
    { name: "Viridis", stops: [{ offset: 0, color: "#440154" }, { offset: 50, color: "#21918c" }, { offset: 100, color: "#fde725" }] },
    { name: "Plasma", stops: [{ offset: 0, color: "#0d0887" }, { offset: 50, color: "#bd3786" }, { offset: 100, color: "#f0f921" }] },
    { name: "Inferno", stops: [{ offset: 0, color: "#000004" }, { offset: 50, color: "#bb3754" }, { offset: 100, color: "#fcffa4" }] },
    { name: "Rocket", stops: [{ offset: 0, color: "#03051a" }, { offset: 50, color: "#b63679" }, { offset: 100, color: "#fcf2f4" }] },
    { name: "Spectral", stops: [{ offset: 0, color: "#d53e4f" }, { offset: 50, color: "#ffffbf" }, { offset: 100, color: "#3288bd" }] }
];

const standardAbbreviations = {
    "Andhra Pradesh": "AP",
    "Arunachal Pradesh": "AR",
    "Chattisgrah": "CG",
    "Dadra and Nagar Haveli and Daman and Diu": "DNH & DD",
    "Haryana": "HR",
    "Himachal Pradesh": "HP",
    "Jammu & Kashmir": "JK",
    "Punjab": "PB",
    "Tamil Nadu": "TN",
    "Telangana": "TG",
    "Uttar Pradesh": "UP",
    "West Bengal": "WB"
};

const svg = d3.select("#world-map");
const gMap = svg.append("g").attr("class", "map-group");
const gStates = gMap.append("g").attr("class", "states-group");
const gLines = gMap.append("g").attr("class", "lines-group");
const gLabels = gMap.append("g").attr("class", "labels-group");
const gHandles = gMap.append("g").attr("class", "handles-group");

const projection = d3.geoNaturalEarth1();
const path = d3.geoPath().projection(projection);

function saveState() {
    stateHistory.push({
        stateData: JSON.parse(JSON.stringify(stateData)),
        config: JSON.parse(JSON.stringify(config))
    });
    if (stateHistory.length > 30) stateHistory.shift();
    const btn = document.getElementById('undo-btn');
    if (btn) btn.disabled = false;
}

function undoState() {
    if (stateHistory.length === 0) return;
    const last = stateHistory.pop();
    stateData = last.stateData;
    filteredData = stateData;
    Object.assign(config, last.config);

    // Sync UI elements (selected subset)
    const ls = document.getElementById('label-size'); if (ls) ls.value = config.labelSize;
    const tv = document.getElementById('title-size'); if (tv) tv.value = config.titleSize;
    const ms = document.getElementById('map-scale'); if (ms) ms.value = config.scale;
    const themeBtn = document.getElementById('theme-toggle');
    document.documentElement.setAttribute('data-theme', config.theme);

    updateSummary();
    renderTable();
    renderGradientStops();
    updateMap();
    if (stateHistory.length === 0) document.getElementById('undo-btn').disabled = true;
}

function applyAbbreviations(name) {
    return standardAbbreviations[name] || name;
}

async function init() {
    createIcons({ icons: { Globe, Download, Settings, Palette, Type, FileText, MousePointer2, Move, Undo, Trash2, Sun, Moon, Plus, Table } });

    try {
        const response = await fetch('./world-map.json');
        geoData = await response.json();

        // Initial mapping: Use Admin-0 name or similar
        const uniqueNames = [...new Set(geoData.features.map(f => f.properties.name || f.properties.admin || "Unknown"))].sort();
        stateData = uniqueNames.map(name => ({
            id: name,
            name: applyAbbreviations(name),
            fullName: name,
            value: Math.floor(Math.random() * 1000),
            dx: 0, dy: 0, vdx: 0, vdy: 15, angle: 0, size: null, vSize: null, labelColor: null, valueColor: null, cdx: 0, cdy: 0
        }));

        filteredData = stateData;

        geoData.features.forEach(f => {
            f.properties._mapped_id = f.properties.name || f.properties.admin || "Unknown";
        });

        setupEventListeners();
        populatePalettes();
        renderGradientStops();
        handleResize();
        updateSummary();
        updateMap();
    } catch (e) { console.error("Initialization Failed:", e); }
}

function updateSummary() {
    const total = stateData.length;
    const valid = stateData.filter(d => d.value !== null);
    const avg = valid.length > 0 ? Math.round(d3.mean(valid, d => d.value)) : 0;

    const countEl = document.getElementById('summary-count');
    const avgEl = document.getElementById('summary-avg');
    if (countEl) countEl.innerText = total;
    if (avgEl) avgEl.innerText = avg;
}

function populatePalettes() {
    const select = document.getElementById('palette-select');
    palettes.forEach(p => {
        const opt = document.createElement('option');
        opt.value = p.name;
        opt.innerText = p.name;
        select.appendChild(opt);
    });
}

function renderGradientStops() {
    const container = document.getElementById('gradient-stops-container');
    if (!container) return;
    container.innerHTML = '';

    config.colorStops.sort((a, b) => a.offset - b.offset).forEach((stop, index) => {
        const div = document.createElement('div');
        div.className = 'color-pickers';
        div.style.alignItems = 'flex-end';
        div.innerHTML = `
            <div class="input-field">
                <label>Stop ${index + 1} (%)</label>
                <input type="number" value="${stop.offset}" min="0" max="100" class="stop-offset" data-index="${index}">
            </div>
            <div class="input-field" style="flex-direction: row; gap: 0.2rem; align-items:center;">
                <input type="color" value="${stop.color.substring(0, 7)}" class="stop-color" data-index="${index}">
                <button class="remove-stop-btn" data-index="${index}" style="background:none; border:none; cursor:pointer; color:var(--text-muted);">×</button>
            </div>
        `;
        container.appendChild(div);
    });

    container.querySelectorAll('.stop-offset').forEach(el => el.addEventListener('change', e => {
        const idx = parseInt(e.target.dataset.index);
        config.colorStops[idx].offset = parseInt(e.target.value);
        updateMap();
    }));

    container.querySelectorAll('.stop-color').forEach(el => el.addEventListener('input', e => {
        const idx = parseInt(e.target.dataset.index);
        config.colorStops[idx].color = e.target.value;
        updateMap();
    }));

    container.querySelectorAll('.remove-stop-btn').forEach(el => el.addEventListener('click', e => {
        if (config.colorStops.length <= 2) return;
        saveState();
        const idx = parseInt(e.target.dataset.index);
        config.colorStops.splice(idx, 1);
        renderGradientStops();
        updateMap();
    }));
}

function updateMap() {
    if (!geoData) return;

    projection.scale(config.scale).translate([width / 2 + config.mapX, height / 2 + config.mapY]);

    const validValues = stateData.filter(d => d.value !== null).map(d => d.value);
    const minVal = validValues.length > 0 ? d3.min(validValues) : 0;
    const maxVal = validValues.length > 0 ? d3.max(validValues) : 1000;

    const colorScale = d3.scaleLinear()
        .domain(config.colorStops.map(s => minVal + (maxVal - minVal) * (s.offset / 100)))
        .range(config.colorStops.map(s => s.color));

    updateLegend(colorScale, minVal, maxVal);

    const titleDisp = d3.select('#map-title-display');
    const titleIn = document.getElementById('map-title-input');
    const rawTitle = titleIn ? titleIn.value : "World Map";

    let titleHtml = rawTitle.replace(/\\n/g, '<br><span style="font-size:0.5em; font-weight:normal; opacity:0.75; display:block; margin-top:5px;">');
    if (titleHtml.includes('<br>')) titleHtml += '</span>';

    titleDisp.html(titleHtml)
        .style("font-size", `${config.titleSize}rem`)
        .style("color", "var(--text-main)")
        .style("transform", `translate(-50%, ${config.titleY}px)`)
        .style("left", `calc(50% + ${config.titleX}px)`)
        .call(d3.drag()
            .on("start", function () { saveState(); })
            .on("drag", function (event) {
                config.titleX += event.dx;
                config.titleY += event.dy;
                d3.select(this)
                    .style("transform", `translate(-50%, ${config.titleY}px)`)
                    .style("left", `calc(50% + ${config.titleX}px)`);
            })
        );

    const states = gStates.selectAll(".state-path").data(geoData.features);
    states.enter().append("path").attr("class", "state-path")
        .merge(states)
        .attr("d", path)
        .attr("fill", d => {
            const data = stateData.find(s => s.id === d.properties._mapped_id);
            if (!data || data.value === null) return "rgba(0,0,0,0.05)";
            return colorScale(data.value);
        })
        .attr("stroke", config.theme === 'dark' ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)")
        .attr("stroke-width", config.borderThickness)
        .on("click", (event, d) => {
            config.selectedState = d.properties._mapped_id;
            highlightInTable(config.selectedState);
            renderLabels();
        });

    renderLabels();
}

function updateLegend(colorScale, minVal, maxVal) {
    const legendEl = d3.select("#map-legend");
    if (!config.showLegend) {
        legendEl.style("display", "none");
        return;
    }

    legendEl.style("display", "block")
        .style("transform", `translate(${config.legendX}px, ${config.legendY}px)`)
        .html("");

    const width = 200;
    const height = 12;

    const svgLegend = legendEl.append("svg").attr("width", 240).attr("height", 50);
    const linearGradient = svgLegend.append("defs").append("linearGradient").attr("id", "legend-gradient")
        .attr("x1", "0%").attr("y1", "0%").attr("x2", "100%").attr("y2", "0%");

    config.colorStops.forEach(stop => {
        linearGradient.append("stop").attr("offset", `${stop.offset}%`).attr("stop-color", stop.color);
    });

    svgLegend.append("rect").attr("width", width).attr("height", height).attr("x", 20).attr("y", 20).style("fill", "url(#legend-gradient)");

    const format = d3.format(",");
    svgLegend.append("text").attr("x", 20).attr("y", 15).text(`${config.valuePrefix}${format(minVal)}${config.valueSuffix}`).style("font-size", "10px").attr("fill", "var(--text-muted)");
    svgLegend.append("text").attr("x", 20 + width).attr("y", 15).attr("text-anchor", "end").text(`${config.valuePrefix}${format(maxVal)}${config.valueSuffix}`).style("font-size", "10px").attr("fill", "var(--text-muted)");
}

function renderLabels() {
    if (!geoData) return;

    stateData.forEach(data => {
        const feature = geoData.features.find(f => f.properties._mapped_id === data.id);
        if (feature) {
            const centroid = path.centroid(feature);
            if (!isNaN(centroid[0])) {
                data.origX = centroid[0];
                data.origY = centroid[1];
                data.x = data.origX + (data.dx || 0);
                data.y = data.origY + (data.dy || 0);
            }
        }
    });

    const labeledData = stateData.filter(d => {
        if (d.value === null) return false;
        if (!config.showAllLabels) return false;
        if (config.showSelectedOnly) {
            return d.id === config.selectedState;
        }
        return true;
    });

    const lines = gLines.selectAll(".leader-line").data(labeledData);
    lines.enter().append("path").attr("class", "leader-line").merge(lines)
        .attr("stroke", config.lineColor)
        .attr("stroke-opacity", config.showLines ? 0.5 : 0)
        .attr("d", d => {
            if (!config.showLines || (Math.abs(d.dx) < 10 && Math.abs(d.dy) < 10)) return "";
            return `M${d.x},${d.y} L${d.origX},${d.origY}`;
        });
    lines.exit().remove();

    const labels = gLabels.selectAll(".label-group").data(labeledData);
    const labelsEnter = labels.enter().append("g").attr("class", "label-group");

    labelsEnter.call(d3.drag()
        .on("start", function () { saveState(); d3.select(this).raise(); })
        .on("drag", function (event, d) {
            d.dx += event.dx; d.dy += event.dy;
            d.x += event.dx; d.y += event.dy;
            renderLabels();
        }));

    labelsEnter.append("text").attr("class", "label-name");
    labelsEnter.append("text").attr("class", "label-value");

    const labelsMerge = labelsEnter.merge(labels);
    labelsMerge.attr("transform", d => `translate(${d.x},${d.y}) rotate(${config.labelAngle})`);

    labelsMerge.select(".label-name")
        .text(d => d.name)
        .attr("font-size", d => d.size || config.labelSize)
        .attr("fill", d => d.labelColor || (config.theme === 'dark' ? "#fff" : "#1e293b"))
        .attr("font-family", config.labelFont)
        .attr("text-anchor", "middle");

    labelsMerge.select(".label-value")
        .text(d => config.showValues ? `${config.valuePrefix}${d3.format(",")(d.value)}${config.valueSuffix}` : "")
        .attr("font-size", d => d.vSize || config.valueSize)
        .attr("fill", d => d.valueColor || (config.theme === 'dark' ? "#e2e8f0" : "#64748b"))
        .attr("font-family", config.labelFont)
        .attr("font-weight", config.valueBold ? "bold" : "normal")
        .attr("dx", d => d.vdx)
        .attr("dy", d => d.vdy)
        .attr("text-anchor", "middle");

    labels.exit().remove();
}

function renderTable() {
    const tbody = document.getElementById('table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    filteredData.forEach(d => {
        const tr = document.createElement('tr');
        if (config.selectedState === d.id) tr.classList.add('selected');

        tr.innerHTML = `
            <td><input type="text" class="ti-name" value="${d.name}"></td>
            <td><input type="number" class="ti-val" value="${d.value}"></td>
            <td><input type="number" class="ti-size" value="${d.size || config.labelSize}"></td>
            <td><input type="color" class="ti-color" value="${d.labelColor || (config.theme === 'dark' ? '#ffffff' : '#1e293b')}"></td>
            <td><input type="number" class="ti-vsize" value="${d.vSize || config.valueSize}"></td>
        `;

        tr.querySelector('.ti-name').addEventListener('input', e => { d.name = e.target.value; updateMap(); });
        tr.querySelector('.ti-val').addEventListener('input', e => {
            d.value = e.target.value === '' ? null : parseFloat(e.target.value);
            updateMap();
            updateSummary();
        });
        tr.querySelector('.ti-size').addEventListener('input', e => { d.size = parseInt(e.target.value); updateMap(); });
        tr.querySelector('.ti-color').addEventListener('input', e => { d.labelColor = e.target.value; updateMap(); });
        tr.querySelector('.ti-vsize').addEventListener('input', e => { d.vSize = parseInt(e.target.value); updateMap(); });

        tbody.appendChild(tr);
    });
}

function highlightInTable(id) {
    const rows = document.querySelectorAll('#table-body tr');
    rows.forEach(row => {
        const nameInput = row.querySelector('.ti-name');
        if (nameInput && (nameInput.value === id || nameInput.value === applyAbbreviations(id))) {
            row.classList.add('selected');
            row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else {
            row.classList.remove('selected');
        }
    });
}

function handleResize() {
    const container = document.getElementById('map-container');
    if (!container || !geoData) return;
    const rect = container.getBoundingClientRect();
    width = rect.width;
    height = rect.height;
    svg.attr("width", width).attr("height", height);

    // Fit the map to the container
    projection.fitSize([width - 40, height - 40], geoData);
    config.scale = projection.scale();
    config.mapX = 0;
    config.mapY = 0;

    // Update UI elements to reflect new baseline
    const ms = document.getElementById('map-scale');
    if (ms) ms.value = Math.round(config.scale);
    const sv = document.getElementById('scale-val');
    if (sv) sv.innerText = Math.round(config.scale);

    updateMap();
}

function setupEventListeners() {
    window.addEventListener('resize', handleResize);

    // Theme Toggle
    document.getElementById('theme-toggle').addEventListener('click', () => {
        saveState();
        config.theme = config.theme === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', config.theme);
        document.getElementById('theme-icon-light').style.display = config.theme === 'light' ? 'block' : 'none';
        document.getElementById('theme-icon-dark').style.display = config.theme === 'dark' ? 'block' : 'none';
        updateMap();
        renderTable();
    });

    // Search
    document.getElementById('country-search').addEventListener('input', (e) => {
        const query = e.target.value.toLowerCase();
        filteredData = stateData.filter(d =>
            d.name.toLowerCase().includes(query) ||
            d.fullName.toLowerCase().includes(query)
        );
        renderTable();
    });

    // Zoom and Pan
    svg.call(d3.drag().on("drag", (event) => {
        config.mapX += event.dx;
        config.mapY += event.dy;
        updateMap();
    }));

    svg.on("wheel", (e) => {
        e.preventDefault();
        const factor = e.deltaY > 0 ? 0.9 : 1.1;
        config.scale *= factor;
        document.getElementById('map-scale').value = Math.round(config.scale);
        document.getElementById('scale-val').innerText = Math.round(config.scale);
        updateMap();
    }, { passive: false });

    // Inputs
    document.getElementById('map-scale').addEventListener('input', e => {
        config.scale = parseInt(e.target.value);
        document.getElementById('scale-val').innerText = config.scale;
        updateMap();
    });

    document.getElementById('title-size').addEventListener('input', e => {
        config.titleSize = parseFloat(e.target.value);
        updateMap();
    });

    document.getElementById('map-title-input').addEventListener('input', updateMap);
    document.getElementById('label-font').addEventListener('change', e => { config.labelFont = e.target.value; updateMap(); });
    document.getElementById('label-angle').addEventListener('input', e => {
        config.labelAngle = parseInt(e.target.value);
        document.getElementById('angle-val').innerText = config.labelAngle + '°';
        updateMap();
    });

    document.getElementById('show-all-labels').addEventListener('change', e => { config.showAllLabels = e.target.checked; updateMap(); });
    document.getElementById('show-selected-only').addEventListener('change', e => {
        config.showSelectedOnly = e.target.checked;
        if (config.showSelectedOnly && !config.selectedState) {
            // Optional: alert or highlight something if no country is selected
        }
        updateMap();
    });
    document.getElementById('show-values').addEventListener('change', e => { config.showValues = e.target.checked; updateMap(); });
    document.getElementById('show-lines').addEventListener('change', e => { config.showLines = e.target.checked; updateMap(); });

    document.getElementById('fit-to-screen').addEventListener('click', handleResize);

    document.getElementById('palette-select').addEventListener('change', e => {
        const palette = palettes.find(p => p.name === e.target.value);
        if (palette) {
            saveState();
            config.colorStops = JSON.parse(JSON.stringify(palette.stops));
            renderGradientStops();
            updateMap();
        }
    });

    document.getElementById('add-stop-btn').addEventListener('click', () => {
        saveState();
        const last = config.colorStops[config.colorStops.length - 1];
        config.colorStops.push({ offset: Math.min(100, last.offset + 10), color: last.color });
        renderGradientStops();
        updateMap();
    });

    document.getElementById('undo-btn').addEventListener('click', undoState);

    document.getElementById('clear-data-btn').addEventListener('click', () => {
        saveState();
        stateData.forEach(d => d.value = null);
        updateMap();
        updateSummary();
        renderTable();
    });

    document.getElementById('csv-upload').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
            const reader = new FileReader();
            reader.onload = (event) => {
                const csvData = d3.csvParse(event.target.result);
                saveState();
                csvData.forEach(row => {
                    const countryName = Object.values(row)[0];
                    const val = parseFloat(Object.values(row)[1]);
                    const match = stateData.find(s =>
                        s.fullName.toLowerCase() === countryName.toLowerCase() ||
                        s.id.toLowerCase() === countryName.toLowerCase()
                    );
                    if (match) match.value = isNaN(val) ? null : val;
                });
                updateSummary();
                renderTable();
                updateMap();
            };
            reader.readAsText(file);
        }
    });

    // Download with baseline reset and transparency
    document.getElementById('download-btn').addEventListener('click', () => {
        const area = document.getElementById('map-export-area');
        const oldScale = config.scale;
        const oldX = config.mapX;
        const oldY = config.mapY;

        // GEMINI.md: Reset to baseline
        config.scale = 200;
        config.mapX = 0;
        config.mapY = 0;
        updateMap();

        const fileName = (document.getElementById('map-title-input').value || "world_map")
            .toLowerCase().replace(/[^a-z0-9]/g, '_') + ".png";

        html2canvas(area, {
            backgroundColor: null, // GEMINI.md: Alpha: 0 (Transparent)
            scale: 2,
            useCORS: true,
            logging: false
        }).then(canvas => {
            const link = document.createElement('a');
            link.download = fileName;
            link.href = canvas.toDataURL("image/png");
            link.click();

            // Restore zoom
            config.scale = oldScale;
            config.mapX = oldX;
            config.mapY = oldY;
            updateMap();
        });
    });
}

init();
renderTable();
