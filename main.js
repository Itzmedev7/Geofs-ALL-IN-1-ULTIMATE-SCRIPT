'use strict';
const githubRepo = 'https://raw.githubusercontent.com/kolos26/GEOFS-LiverySelector/main';
let jsDelivr = 'https://cdn.jsdelivr.net/gh/kolos26/GEOFS-LiverySelector@main';
const noCommit = jsDelivr;
const version = '3.6.3';

const liveryobj = {};
const mpLiveryIds = {};
const mLiveries = {};
const origHTMLs = {};
const uploadHistory = JSON.parse(localStorage.lsUploadHistory || '{}');
const LIVERY_ID_OFFSET = 10e3;
const ML_ID_OFFSET = 1e3;
let links = [];
let airlineobjs = [];
let whitelist;
let mpAirlineobjs = {};
const LS_KEY = 'l';
const LOG_STYLE = "white-space:nowrap;display:inline;color:";
const log = (e, t = "log") => console[t]("%c[%cLivery%cSelector%c] %c", LOG_STYLE + "inherit;", LOG_STYLE + "#bcc3cb;", LOG_STYLE + "#3f5f8a;", LOG_STYLE + "inherit;", LOG_STYLE + "inherit;", e);

(async function init() {
    // latest commit fetch
    try {
        const res = await fetch(`${githubRepo}/commit.txt`);
        if (!res.ok) jsDelivr = githubRepo;
        const commit = (await res.text()).trim();
        if (!/^[a-f0-9]{40}$/.test(commit)) jsDelivr = githubRepo;
        jsDelivr = jsDelivr.replace("@main", `@${commit}`);
    } catch (err) {jsDelivr = githubRepo};
    
    // styles
    fetch(`${jsDelivr}/styles.css`).then(async data => {
        const styleTag = createTag('style', { type: 'text/css' });
        styleTag.textContent = await data.text();
        document.head.appendChild(styleTag);
    });

    //Load liveries (@todo: consider optimising livery.json or converting it to a different datatype)
    fetch(`${jsDelivr}/livery.json`).then(handleLiveryJson);
    // Panel for list
    const listDiv = appendNewChild(document.querySelector('.geofs-ui-left'), 'div', {
        id: 'listDiv',
        class: 'geofs-list geofs-toggle-panel livery-list',
        'data-noblur': 'true',
        'data-onshow': '{geofs.initializePreferencesPanel()}', // are these properties needed?
        'data-onhide': '{geofs.savePreferencesPanel()}'
    });
    listDiv.innerHTML = generateListHTML();
    
    // one big event listener for the main livery list instead of multiple event listeners
    const livList = document.querySelector("#liverylist");
    livList.addEventListener('click', function ({ target }) {
        if (target.nodeName === "I") return void window.LiverySelector.star(target); // if the element clicked is a star, run the star function
        const idx = parseInt(target.closest('li').getAttribute('data-idx')); // convert to int because attributes are stored as strings
        if (idx === void 0) return; // avoid livery selection when other stuff is pressed
        const airplane = LiverySelector.liveryobj.aircrafts[getACPath()]
        , livery = airplane.liveries[idx];
        livery.disabled || (loadLivery(livery.texture, airplane.index, airplane.parts, livery.materials),
        livery.mp != 'disabled' && setInstanceId(idx, livery.alias));
    }); // uses || (logical OR) to run the right side code only if livery.disabled is falsy
    livList.addEventListener('error', function(e) {
        const defaultThumb = `${noCommit}/thumbs/${geofs.aircraft.instance.id}.webp`;
        if (e.target.tagName !== 'IMG' || e.target.src === defaultThumb) return;
        e.target.onerror = null;
        e.target.src = defaultThumb;
    }, true);
    
    document.querySelector("#listDiv > ul#favorites").addEventListener("click", function ({ target }) {
        if (target.nodeName != "LI") return;
        const $match = $(`#liverylist > [id='${$(target).attr("id").replace("_favorite", "_button")}']`) // find the matching livery list item
        if ($match.length === 0) return void ui.notification.show(`ID: ${$(target).attr("id")} is missing a liveryList counterpart.`)
        $match.click();
    });

    const potatoCheckbox = document.querySelector("#livery-potato-mode");
    potatoCheckbox.addEventListener("change", function () {
        geofs.setPreferenceFromInput(this);
        document.querySelector(".potato-mode-search").classList.toggle("geofs-visible", this.checked);
        geofs.savePreferences();
        window.LiverySelector[this.checked ? "potatoSearch" : "search"](document.querySelector("#searchlivery").value);
    });
    window.executeOnEventDone("geofsInitialized", () => {
        potatoCheckbox.checked = geofs.preferences.liveryPotato;
        document.querySelector(".potato-mode-search").classList.toggle("geofs-visible", potatoCheckbox.checked);
    });
    document.querySelector(".potato-mode-search").addEventListener("click", function () {
        if (!geofs.preferences.liveryPotato) return;
        window.LiverySelector.potatoSearch(document.querySelector("#searchlivery").value);
    })
    // Button for panel
    const geofsUiButton = document.querySelector('.geofs-ui-bottom');
    const insertPos = geofs.version >= 3.6 ? 4 : 3;
    geofsUiButton.insertBefore(generatePanelButtonHTML(), geofsUiButton.children[insertPos]);

    //remove original buttons
    const origButtons = document.getElementsByClassName('geofs-liveries geofs-list-collapsible-item');
    Object.values(origButtons).forEach(btn => btn.parentElement.removeChild(btn));

    //Init airline databases
    if (localStorage.getItem('links') === null) {
        localStorage.links = '';
    } else {
        links = localStorage.links.split(",");
        links.forEach(async function (e) {
            await fetch(e).then(res => res.json()).then(data => airlineobjs.push(data));
            airlineobjs[airlineobjs.length - 1].url = e.trim();
        });
    }
    fetch(`${jsDelivr}/whitelist.json`).then(res => res.json()).then(data => whitelist = data);

    // Start multiplayer
    scheduleMultiplayerUpdate();

    window.addEventListener("keyup", function (e) {
        if (e.target.classList.contains("geofs-stopKeyupPropagation")) {
            e.stopImmediatePropagation();
        }
        if (e.key === LS_KEY) {
            ui.panel.toggle(".livery-list");
            LiverySelector.togglePanel();
        }
    });
})();

/**
 * @param {Response} data
 */
async function handleLiveryJson(data) {
    const json = await data.json();
    Object.keys(json).forEach(key => liveryobj[key] = json[key]);
    
    if (liveryobj.commit) jsDelivr = jsDelivr.replace("@main", "@" + liveryobj.commit)
    
    if (liveryobj.version != version) {
        document.querySelector('.livery-list h3').appendChild(
            createTag('a', {
                href: 'https://github.com/kolos26/GEOFS-LiverySelector/releases/latest',
                target: '_blank',
                style: 'display:block;width:100%;text-decoration:none;text-align:center;background-color:red;color:white;margin-top: 3px;'
            }, 'Update available: ' + liveryobj.version)
        );
    }
    // mark aircraft with livery icons
    Object.keys(liveryobj.aircrafts).forEach(ac_path => {
        let ac = liveryobj.aircrafts[ac_path];
        let aircraftId = ac.acid;
        if (!ac.logo) {
            return; //return if only the id is used by extra vehicles
        }
        const element = document.querySelector(`[data-aircraft='${aircraftId}']`);
        // save original HTML for later use (reload, aircraft change, etc..)
        if (element) {
            if (!origHTMLs[aircraftId]) {
                origHTMLs[aircraftId] = element.innerHTML;
            }

        // use orig HTML to concatenate so theres only ever one icon
        if (ac.liveries.length >= 2) {
            element.innerHTML = origHTMLs[aircraftId] +
                createTag('img', {
                    src: `${noCommit}/liveryselector-logo-small.svg`,
                    style: 'height:30px;width:auto;margin-left:20px;',
                    title: 'Liveries available'
                }).outerHTML;

                if (ac.mp != "disabled")
                    element.innerHTML += createTag('small', {
                        title: 'Liveries are multiplayer compatible\n(visible to other players)'
                    }, '🎮').outerHTML;
        }
        else {
            element.innerHTML = origHTMLs[aircraftId] +
                createTag('img', {
                    src: `${noCommit}/liveryselector-logo-small.svg`,
                    style: 'height:30px;width:auto;margin-left:20px;filter:grayscale(100%);opacity:0.5;',
                    title: 'Aircraft supported'
                }).outerHTML;
        }
        }
        });

        Object.keys(liveryobj.aircrafts).forEach(aircraftId => {
            liveryobj.aircrafts[aircraftId].liveries.forEach((e, t) => e.idx ||= t);
            liveryobj.aircrafts[aircraftId].liveries.sort((e, t) => e.name.localeCompare(t.name, undefined, { sensitivity: 'base' }));
        })
}

async function scheduleMultiplayerUpdate() {
    try {
        await updateMultiplayer();
    } catch (e) {
        log(e, "error");
    } finally {
        setTimeout(scheduleMultiplayerUpdate, 5000);
    }
}
scheduleMultiplayerUpdate();

/**
 * Triggers GeoFS API to load texture
 *
 * @param {string[]} texture
 * @param {number[]} index
 * @param {number[]} parts
 * @param {Object[]} mats
 */
function loadLivery(texture, index, parts, mats) {
    //change livery
    for (let i = 0; i < texture.length; i++) {
        const model3d = geofs.aircraft.instance.definition.parts[parts[i]]['3dmodel'];
        // check for material definition (for untextured parts)
        if (typeof texture[i] === 'object') {
            if (texture[i].material !== undefined) {
                const mat = mats[texture[i].material];
                model3d._model.getMaterial(mat.name)
                    .setValue(Object.keys(mat)[1], new Cesium.Cartesian4(...mat[Object.keys(mat)[1]], 1.0));
            }
            continue;
        }
        try {
            if (geofs.version == 2.9) {
                geofs.api.Model.prototype.changeTexture(texture[i], index[i], model3d);
            } else if (geofs.version >= 3.0 && geofs.version <= 3.7) {
                geofs.api.changeModelTexture(model3d._model, texture[i], index[i]);
            } else {
                geofs.api.changeModelTexture(model3d._model, texture[i], { index: index[i] });
            }
        } catch (error) {
            geofs.api.notify("Hmmm... we can't find this livery, check the console for more info.");
            console.log(error);
            (error, "error");
        }
    }
}

/**
 * Load liveries from text input fields
 */
function inputLivery() {
    const airplane = getCurrentAircraft();
    const inputFields = document.getElementsByName('textureInput');
    const texture = [];
    inputFields.forEach(e => texture.push(e.value));
    loadLivery(generateTextureList(texture, airplane.labels, airplane.defshader), airplane.index, airplane.parts);
}

/**
 * Submit livery for review
 */
function submitLivery() {
    const airplane = getCurrentAircraft();
    const textures = airplane.liveries[0].texture;
    const inputFields = document.getElementsByName('textureInput');
    const formFields = {};
    document.querySelectorAll('.livery-submit input').forEach(f => formFields[f.id.replace('livery-submit-', '')] = f);
    if (!localStorage.liveryDiscordId || localStorage.liveryDiscordId.length < 6) {
        return alert('Invalid Discord User id!');
    }
    if (formFields.liveryname.value.trim().length < 3) {
        return alert('Invalid Livery Name!');
    }
    if (!formFields['confirm-perms'].checked || !formFields['confirm-legal'].checked) {
        return alert('Confirm all checkboxes!');
    }
    const json = {
        name: formFields.liveryname.value.trim(),
        credits: formFields.credits.value.trim(),
        texture: [],
        materials: {}
    };
    if (!json.name || json.name.trim() == '') {
        return;
    }
    const hists = [];
    const embeds = [];
    let valid = true;
    inputFields.forEach((f, i) => {
        if (f.type === "text"){
            f.value = f.value.trim();
            if (f.value.match(/^https:\/\/.+/i)) {
                const hist = Object.values(uploadHistory).find(o => o.url == f.value);
                if (!hist) {
                    valid = false;
                    return alert('Only self-uploaded imgbb links work for submitting!');
                }
                if (hist.expiration > 0) {
                    valid = false;
                    return alert('Can\'t submit expiring links! DISABLE "Expire links after one hour" option and re-upload texture:\n' + Object.keys(airplane.labels)[i]);
                }
                embeds.push({
                    title: Object.keys(Object.keys(airplane.labels))[i] + ' (' + (Math.ceil(hist.size / 1024 / 10.24) / 100) + 'MB, ' + hist.width + 'x' + hist.height + ')',
                    description: f.value,
                    image: { url: f.value },
                    fields: [
                        { name: 'Timestamp', value: new Date(hist.time * 1e3), inline: true },
                        { name: 'File ID', value: hist.id, inline: true },
                    ]
                });
                hists.push(hist);
                json.texture.push(f.value);
            } else {
                json.texture.push(textures[i]);
            }
        } else if (f.type === "color"){
            json.materials[f.id] = [parseInt(f.value.substring(1, 3), 16) / 255, parseInt(f.value.substring(3, 5), 16) / 255, parseInt(f.value.substring(5, 7), 16) / 255]
        }
    });
    if (!valid) return;
    if (!embeds.length)
        return alert('Nothing to submit, upload images first!');

    const submittedCombos = getSubmittedCombos();
    const currentCombo = { texture: json.texture, materials: json.materials };
    const alreadySubmitted = submittedCombos.some(combo => combosEqual(combo, currentCombo));
    if (alreadySubmitted) {
        alert('This livery has already been submitted!');
        return;
    }

    const content = [
        `Livery upload by <@${localStorage.liveryDiscordId}>`,
        `__Plane:__ \`${getACPath()}\` ${geofs.aircraft.instance.aircraftRecord.name}`,
        `__Livery Name:__ \`${json.name}\``,
        '```json\n' + JSON.stringify(json, null, 2) + '```'
    ];

    fetch('https://livery-submit-proxy.liveryselector.workers.dev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: content.join('\n'), embeds })
    }).then(res => {
        hists.forEach(hist => {
            hist.submitted = hist.submitted || Math.round(new Date() / 1000);
        });
        localStorage.lsUploadHistory = JSON.stringify(uploadHistory);
        submittedCombos.push({ texture: json.texture, materials: json.materials });
        saveSubmittedCombos(submittedCombos);
        alert("You're livery has been submitted. You can check the #livery-submission channel on the GeoFS LiverySelector discord server.");
    });
}

function getSubmittedCombos() {
    try {
        const raw = JSON.parse(localStorage.getItem('submittedCombos') || '[]');
        return raw.map(combo => Array.isArray(combo) ? { texture: combo, materials: {} } : combo);
    } catch (err) {
        log('Corrupt submittedCombos data, resetting.', 'warn');
        return [];
    }
}

function saveSubmittedCombos(combos) {
    localStorage.setItem('submittedCombos', JSON.stringify(combos));
}

function combosEqual(a, b) {
    if (a.texture.length !== b.texture.length) return false;
    if (!a.texture.every((url, idx) => url === b.texture[idx])) return false;

    const aKeys = Object.keys(a.materials || {});
    const bKeys = Object.keys(b.materials || {});
    if (aKeys.length !== bKeys.length) return false;

    return aKeys.every(key => {
        const aVal = a.materials[key];
        const bVal = (b.materials || {})[key];
        if (!bVal || aVal.length !== bVal.length) return false;
        return aVal.every((v, i) => v === bVal[i]);
    });
}

/**
 *  main livery list
 */
function listLiveries() {
    const livList = $('#liverylist').html('');
    const tempFrag = document.createDocumentFragment()
    , thumbsDir = noCommit + '/thumbs'
    , acftId = getACPath()
    , airplane = getCurrentAircraft(); // chained variable declarations
    $('#listDiv').attr('data-ac', acftId); // tells us which aircraft's liveries are loaded
    for (let i = 0; i < airplane.liveries.length; i++) {
        const e = airplane.liveries[i];
        if (e.disabled) continue;
        const listItem = $('<li/>', {id: [airplane.acid, e.name, 'button'].join('_'), class: 'livery-list-item', "data-idx": i});
        listItem.append($('<span/>').text(e.name));
        listItem.toggleClass('offi', airplane.acid <= 102).toggleClass("geofs-visible", !geofs.preferences.liveryPotato); // if param2 is true, it'll add 'offi', if not, it will remove 'offi'
        airplane.acid <= 102 && listItem.append($('<img/>', {loading: 'lazy', src: [thumbsDir, airplane.acid, airplane.acid + '-' + e.idx + '.webp'].join('/')}));
        e.credits && e.credits.length && $('<small/>').text(`by ${e.credits}`).appendTo(listItem);
        $('<i/>', { id: airplane.acid + "_" + e.name, 'data-ac': acftId, 'data-name': e.name }).appendTo(listItem);
        listItem.appendTo(tempFrag);
    }
    livList.append(tempFrag);
    loadFavorites();
    loadAirlines();
    addCustomForm();
}

function loadFavorites() {
    const favorites = getFavorites();
    $("#favorites").empty();
    const acPath = getACPath();
    const airplane = getCurrentAircraft();
    (favorites[acPath] || []).forEach(function (liveryName) {
        const starEl = domById(airplane.acid + "_" + liveryName);
        if (starEl) star(starEl);
    });
}

function loadAirlines() {
    domById("airlinelist").innerHTML = '';
    const airplane = getCurrentAircraft();
    airlineobjs.forEach(function(airline) {
        let airlinename = appendNewChild(domById('airlinelist'), 'li', {
            style: "color:" + airline.color + ";background-color:" + airline.bgcolor + "; font-weight: bold;"
        });
        airlinename.textContent = airline.name;
        let removebtn = appendNewChild(airlinename, "button", {
            class: "mdl-button mdl-js-button mdl-button--raised mdl-button",
            style: "float: right; margin-top: 6px; background-color: #9e150b;",
        });
        removebtn.addEventListener("click", () => {LiverySelector.removeAirline(airline.url)})
        removebtn.textContent = "- Remove airline";
        if (Object.keys(airline.aircrafts).includes(getACPath())) { // va json indexed by ac_path
            airline.aircrafts[getACPath()].liveries.sort((e, t) => e.name.localeCompare(t.name, undefined, { sensitivity: 'base' }))
            airline.aircrafts[getACPath()].liveries.forEach(function (e, i) {
                let listItem = appendNewChild(domById('airlinelist'), 'li', {
                    id: [geofs.aircraft.instance.id, e.name, 'button'].join('_'),
                    class: 'livery-list-item'
                });
                listItem.addEventListener("click", () => {
                    loadLivery(generateTextureList(e.texture, airplane.labels, airplane.defshader), airplane.index, airplane.parts, e.materials);
                    if (airplane.mp != 'disabled' && whitelist.includes(airline.url.trim())) {
                        setInstanceId(i, e.alias, airline.url);
                    }
                });
                listItem.appendChild(safeCreateTag('span', { class: 'livery-name' }, e.name));
                    if (e.credits && e.credits.length) {
                        listItem.appendChild(safeCreateTag('small', {}, `by ${e.credits}`));
                    }
            });
        }
        else if (Object.keys(airline.aircrafts).includes(geofs.aircraft.instance.id)) {
            airline.aircrafts[geofs.aircraft.instance.id].liveries.forEach(function (e, i) {
                let listItem = appendNewChild(domById('airlinelist'), 'li', {
                    id: [geofs.aircraft.instance.id, e.name, 'button'].join('_'),
                    class: 'livery-list-item'
                });
                listItem.addEventListener("click", () => {
                    loadLivery(generateTextureList(e.texture, airplane.labels, airplane.defshader), airplane.index, airplane.parts, e.materials);
                    if (airplane.mp != 'disabled' && whitelist.includes(airline.url.trim())) {
                        setInstanceId(i, e.alias, airline.url);
                    }
                });
                listItem.appendChild(safeCreateTag('span', { class: 'livery-name' }, e.name));
                if (e.credits && e.credits.length) {
                    listItem.appendChild(safeCreateTag('small', {}, `by ${e.credits}`));
                }
            });
        }
    });
}

function generateTextureList(textures, labels, def){
    Object.values(labels).forEach((slots, idx) => {
        slots.forEach((index) =>{
            if (textures[idx]){
                def[index] = textures[idx];
            }
        });
    });
    return def;
}

function addCustomForm() {
    document.querySelector('#livery-custom-tab-upload .upload-fields').innerHTML = '';
    document.querySelector('#livery-custom-tab-direct .upload-fields').innerHTML = '';
    const airplane = getCurrentAircraft();
    const textures = airplane.liveries[0].texture.filter(t => typeof t !== 'object');
    const labels = Object.entries(airplane.labels);
    if (textures.length){
        labels.forEach((e) => {
            createUploadButton(e[0]);
            createDirectButton(e[0], e[1]);
        });
    }
    if (airplane.liveries[0].materials) {
        airplane.liveries[0].materials.forEach((material, key) => {
            let partlist = [];
            airplane.liveries[0].texture.forEach((e, k) => {
                if (typeof(e) === 'object'){
                    if (e.material == key){
                        partlist.push(airplane.parts[k]);
                    }
                }
            });
            createColorChooser(material.name, Object.keys(material)[1], partlist);
            createUploadColorChooser(material.name, Object.keys(material)[1], partlist);
        })
    }
    // click first tab to refresh button status
    document.querySelector('.livery-custom-tabs li').click();
}
function debounceSearch (func) {
    let timeoutId = null;
    return (text) => {
        clearTimeout(timeoutId);
        if (geofs.preferences.liveryPotato) return;
        timeoutId = setTimeout(() => {
            func(text);
        }, 250); // debounces for 250 ms
    };
}
const search = debounceSearch(text => {
    if (geofs.preferences.liveryPotato) return;
    const liveries = document.getElementById('liverylist').children; // .children is better than .childNodes
    if (text == '') {
        log("Potato mode: " + geofs.preferences.liveryPotato);
        for (const a of liveries) a.classList.toggle('geofs-visible', !geofs.preferences.liveryPotato);
        return;
    }
    console.log(text);
    text = text.toLowerCase(); // query string lowered here to avoid repeated calls
    for (let i = 0; i < liveries.length; i++) {
        const e = liveries[i]
        , v = e.classList.contains('geofs-visible')
        if (e.textContent.toLowerCase().includes(text)) { // textContent better than innerText
            if (!v) e.classList.add('geofs-visible');
        } else {
            if (v) e.classList.remove('geofs-visible');
        }
    };
});

function potatoSearch(text) {
    const liveries = document.getElementById('liverylist').children;
    if (text == '') {
        for (const a of liveries) a.classList.toggle('geofs-visible', false);
        return;
    }
    text = text.toLowerCase();
    for (let i = 0; i < liveries.length; i++) {
        const e = liveries[i]
        , v = e.classList.contains('geofs-visible');
        e.textContent.toLowerCase().includes(text) ? (v || e.classList.add('geofs-visible')) : (v && e.classList.remove('geofs-visible'));
    };
}

function changeMaterial(name, color, type, partlist){
    let r = parseInt(color.substring(1, 3), 16) / 255
    let g = parseInt(color.substring(3, 5), 16) / 255
    let b = parseInt(color.substring(5, 7), 16) / 255
    partlist.forEach(part => {
        geofs.aircraft.instance.definition.parts[part]['3dmodel']._model.getMaterial(name).setValue(type, new Cesium.Cartesian4(r, g, b, 1.0));
    });
}

function getFavorites() {
    try {
        return JSON.parse(localStorage.getItem('favorites') || '{}');
    } catch (err) {
        log('Corrupt or legacy favorites data, resetting.', 'warn');
        return {};
    }
}

function saveFavorites(favorites) {
    localStorage.setItem('favorites', JSON.stringify(favorites));
}

/**
 * Mark as favorite
 *
 * @param {HTMLElement} element
 */
function star(element) {
    const e = element.classList;
    const acPath = element.dataset.ac;
    const liveryName = element.dataset.name;
    const favorites = getFavorites();
    const list = favorites[acPath] || [];

    if (e.contains("checked")) {
        const idx = list.indexOf(liveryName);
        if (idx !== -1) list.splice(idx, 1);
        if (list.length) favorites[acPath] = list;
        else delete favorites[acPath];
        domById('favorites').removeChild(domById([element.id, 'favorite'].join('_')));
    } else {
        favorites[acPath] = [...new Set([...list, liveryName])];
        const btn = domById([element.id, 'button'].join('_'));
        const fbtn = appendNewChild(domById('favorites'), 'li', { id: [element.id, 'favorite'].join('_'), class: 'livery-list-item' });
        fbtn.innerText = btn.children[0].innerText;
    }
    saveFavorites(favorites);
    e.toggle('checked');
}

/**
 * @param {string} id
 */
function createUploadButton(id) {
    const customDiv = document.querySelector('#livery-custom-tab-upload .upload-fields');
    appendNewChild(customDiv, 'input', {
        type: 'file',
        onchange: 'LiverySelector.uploadLivery(this)'
    });
    appendNewChild(customDiv, 'input', {
        type: 'text',
        name: 'textureInput',
        class: 'mdl-textfield__input address-input',
        placeholder: id,
        id: id
    });
    appendNewChild(customDiv, 'br');
}

/**
 * @param {string} id
 * @param {number} i
 */
function createDirectButton(id, idxArray) {
    const customDiv = document.querySelector('#livery-custom-tab-direct .upload-fields');
    let filechooser = appendNewChild(customDiv, 'input', {
        type: 'file',
    });
    filechooser.addEventListener("change", () => {loadLiveryDirect(filechooser, idxArray)})
    appendNewChild(customDiv, 'span').textContent = id;
    appendNewChild(customDiv, 'br');
}

function createColorChooser(name, type, partlist) {
    const customDiv = document.querySelector('#livery-custom-tab-direct .upload-fields');
    const colorInput = appendNewChild(customDiv, 'input', {
        type: 'color',
        name: name,
        class: 'colorChooser',
    });
    colorInput.addEventListener('change', () => changeMaterial(name, colorInput.value, type, partlist));
    appendNewChild(customDiv, 'span').textContent = name;
    appendNewChild(customDiv, 'br');
}

function createUploadColorChooser(name, type, partlist) {
    const customDiv = document.querySelector('#livery-custom-tab-upload .upload-fields');
    const colorInput = appendNewChild(customDiv, 'input', {
        type: 'color',
        name: "textureInput",
        id: name,
        class: 'colorChooser',
    });
    colorInput.addEventListener('change', () => changeMaterial(name, colorInput.value, type, partlist));
    appendNewChild(customDiv, 'span').textContent = name;
    appendNewChild(customDiv, 'br');
}

/**
 * @param {HTMLInputElement} fileInput
 * @param {number} i
 */
function loadLiveryDirect(fileInput, idxArray) {
    log("loaddirect called");
    const reader = new FileReader();
    reader.addEventListener('load', (event) => {
        const airplane = getCurrentAircraft();
        const textures = airplane.liveries[0].texture;
        const newTexture = event.target.result;
            loadLivery(Array(idxArray.length).fill(newTexture), airplane.index.filter((_, i) => idxArray.includes(i)), airplane.parts.filter((_, i) => idxArray.includes(i)));
        fileInput.value = null;
    });
    // read file (if there is one)
    fileInput.files.length && reader.readAsDataURL(fileInput.files[0]);
}

/**
 * @param {HTMLInputElement} fileInput
 */
function uploadLivery(fileInput) {
    if (!fileInput.files.length)
        return;
    if (!localStorage.imgbbAPIKEY) {
        alert('No imgbb API key saved! Check API tab');
        fileInput.value = null;
        return;
    }
    const form = new FormData();
    form.append('image', fileInput.files[0]);
    if (localStorage.liveryAutoremove === '1')
        form.append('expiration', 3600);

    const settings = {
        'url': `https://api.imgbb.com/1/upload?key=${localStorage.imgbbAPIKEY}`,
        'method': 'POST',
        'timeout': 0,
        'processData': false,
        'mimeType': 'multipart/form-data',
        'contentType': false,
        'data': form
    };

    $.ajax(settings).done(function (response) {
        const jx = JSON.parse(response);
        log(jx.data.url);
        fileInput.nextSibling.value = jx.data.url;
        fileInput.value = null;
        if (!uploadHistory[jx.data.id] || (uploadHistory[jx.data.id].expiration !== jx.data.expiration)) {
            uploadHistory[jx.data.id] = jx.data;
            localStorage.lsUploadHistory = JSON.stringify(uploadHistory);
        }
    });
}

function handleCustomTabs(e) {
    e = e || window.event;
    const src = e.target || e.srcElement;
    const tabId = src.innerHTML.toLocaleLowerCase();
    // iterate all divs and check if it was the one clicked, hide others
    domById('customDiv').querySelectorAll(':scope > div').forEach(tabDiv => {
        if (tabDiv.id != ['livery-custom-tab', tabId].join('-')) {
            tabDiv.style.display = 'none';
            return;
        }
        tabDiv.style.display = '';
        // special handling for each tab, could be extracted
        switch (tabId) {
            case 'upload': {
                const fields = tabDiv.querySelectorAll('input[type="file"]');
                fields.forEach(f => localStorage.imgbbAPIKEY ? f.classList.remove('err') : f.classList.add('err'));
                const apiKeys = !!localStorage.liveryDiscordId && !!localStorage.imgbbAPIKEY;
                tabDiv.querySelector('.livery-submit .api').style.display = apiKeys ? '' : 'none';
                tabDiv.querySelector('.livery-submit .no-api').style.display = apiKeys ? 'none' : '';
            } break;

            case 'download': {
                reloadDownloadsForm(tabDiv);
            } break;

            case 'api': {
                reloadSettingsForm();
            } break;
        }
    });

}

/**
 * reloads texture files for current airplane
 *
 * @param {HTMLElement} tabDiv
 */
function reloadDownloadsForm(tabDiv) {
    const airplane = getCurrentAircraft();
    const liveries = airplane.liveries;
    const defaults = liveries[0];
    const fields = tabDiv.querySelector('.download-fields');
    fields.innerHTML = '';
    liveries.forEach((livery, liveryNo) => {
        const textures = livery.texture.filter(t => typeof t !== 'object');
        if (!textures.length) return; // ignore material defs
        appendNewChild(fields, 'h7').textContent = livery.name;
        const wrap = appendNewChild(fields, 'div');
        textures.forEach((href, i) => {
            if (typeof href === 'object') return;
            if (liveryNo > 0 && href == defaults.texture[i]) return;
            if (Object.keys(airplane.labels)[i] == undefined) return;
            const link = appendNewChild(wrap, 'a', {
                href, target: '_blank',
                class: "mdl-button mdl-button--raised mdl-button--colored"
            });
            link.textContent = Object.keys(airplane.labels)[i];
        });
    });
}

/**
 * reloads settings form after changes
 */
function reloadSettingsForm() {
    const apiInput = domById('livery-setting-apikey');
    apiInput.placeholder = localStorage.imgbbAPIKEY ?
        'API KEY SAVED ✓ (type CLEAR to remove)' :
        'API KEY HERE';

    const removeCheckbox = domById('livery-setting-remove');
    removeCheckbox.checked = (localStorage.liveryAutoremove === '1');

    const discordInput = domById('livery-setting-discordid');
    discordInput.value = localStorage.liveryDiscordId || '';
}

/**
 * saves setting, gets setting key from event element
 *
 * @param {HTMLElement} element
 */
function saveSetting(element) {
    const id = element.id.replace('livery-setting-', '');
    switch (id) {
        case 'apikey': {
            if (element.value.length) {
                if (element.value.trim().toLowerCase() == 'clear') {
                    delete localStorage.imgbbAPIKEY;
                } else {
                    localStorage.imgbbAPIKEY = element.value.trim();
                }
                element.value = '';
            }
        } break;

        case 'remove': {
            localStorage.liveryAutoremove = element.checked ? '1' : '0';
        } break;

        case 'discordid': {
            localStorage.liveryDiscordId = element.value.trim();
        } break;
    }
    reloadSettingsForm();
}

async function addAirline() {
    let url = prompt("Enter URL to the json file of the airline:");
    if (!links.includes(url)) {
        links.push(url);
        localStorage.links += `,${url}`
        await fetch(url).then(res => res.json()).then(data => airlineobjs.push(data));
        airlineobjs[airlineobjs.length - 1].url = url.trim();
        loadAirlines();
    } else {
        alert("Airline already added");
    }
}
function removeAirline(url) {
    removeItem(links, url.trim());
    if (links.toString().charAt(0) === ","){
        localStorage.links = links.toString().slice(1);
    } else {
        localStorage.links = links.toString();
    }
    airlineobjs.forEach(function (e, index) {
        if (e.url.trim() === url.trim()) {
            airlineobjs.splice(index, 1);
        }
    });
    loadAirlines();
}

/**
 * @returns {object} current aircraft from liveryobj
 */
function getCurrentAircraft() {
    return liveryobj.aircrafts[getACPath()];
}

function getACPath(){
    return geofs.aircraft.instance.fullPath.split("/")[geofs.aircraft.instance.fullPath.split("/").length-2];
}

function setInstanceId(id, alias, url=undefined) {
    geofs.aircraft.instance.liveryId = {ac_path: getACPath(), idx: id +  LIVERY_ID_OFFSET, url: url, [Symbol.toPrimitive](hint) {if (hint === "default"){if(alias) return alias; else return String(LIVERY_ID_OFFSET);} return null;}};
}

async function updateMultiplayer() {
    const users = Object.values(multiplayer.visibleUsers);

    const texturePromises = users.map(async u => {
        let liveryEntry;
        let otherId = u.currentLivery;
        if (otherId !== null && typeof otherId === "object"){
            if (otherId.url === undefined){
                liveryEntry = liveryobj.aircrafts[otherId.ac_path];
                otherId = otherId.idx;
            } else if (whitelist.includes(otherId.url)){
                if (mpAirlineobjs[otherId.url] === undefined){
                    try {
                        await fetch(otherId.url).then(res => res.json()).then(data => mpAirlineobjs[otherId.url] = data);
                    } catch (err) {
                        log(`Failed to fetch airline data: ${otherId.url}\n${err}`, "error");
                        return; // bail out for this user only, don't crash the whole batch
                    }
                    if (!mpAirlineobjs[otherId.url]?.aircrafts) {
                        log(`Airline JSON missing 'aircrafts' field: ${otherId.url}`, "error");
                        return;
                    }
                    let mp_data;
                    Object.keys(mpAirlineobjs[otherId.url].aircrafts).forEach(ac => {
                        if (liveryobj.aircrafts[ac] !== undefined) { // va file indexed by path
                            mpAirlineobjs[otherId.url].aircrafts[ac].mp = liveryobj.aircrafts[ac].mp;
                        } else { // va indexed by id
                            Object.keys(liveryobj.aircrafts).forEach(ac_path => {
                                let ac = liveryobj.aircrafts[ac_path];
                                if (mpAirlineobjs[otherId.url].aircrafts[ac.acid] !== undefined){
                                    mpAirlineobjs[otherId.url].aircrafts[ac.acid].mp = ac.mp;
                                }
                            });
                        }
                    });
                }
                liveryEntry = mpAirlineobjs[otherId.url].aircrafts[otherId.ac_path];
                if (liveryEntry === undefined){ // va indexed by id
                    liveryEntry = mpAirlineobjs[otherId.url].aircrafts[u.aircraft];
                }
                otherId = otherId.idx;
            }
        } else {
            Object.keys(liveryobj.aircrafts).forEach(ac_path => {
                let ac = liveryobj.aircrafts[ac_path];
                if (u.aircraft == ac.acid){
                    liveryEntry = ac;
                }
            });
        }
        let textures = [];

        if (!liveryEntry || !u.model || liveryEntry.mp == 'disabled') {
            return; // without livery or disabled
        }

        if (mpLiveryIds[u.id] === otherId) {
            return; // already updated
        }


        if (otherId >= ML_ID_OFFSET && otherId < LIVERY_ID_OFFSET) {
            textures = getMLTexture(u, otherId, liveryEntry); // ML range 1k–10k
        } else if (
            (otherId >= LIVERY_ID_OFFSET && otherId < LIVERY_ID_OFFSET * 2)
        ) {
            textures = await getMPTexture(u, liveryEntry, otherId); // LS range 10k+10k
        } else {
            return; // game-managed livery
        }

        textures.forEach(texture => {
            if (texture.material !== undefined) {
                applyMPMaterial(
                    u.model,
                    texture.material,
                    texture.type,
                    texture.color
                );
            } else {
                applyMPTexture(
                    texture.uri,
                    texture.tex,
                    img => u.model.changeTexture(img, { index: texture.index })
                );
            }
        });
        mpLiveryIds[u.id] = otherId;
    });

    await Promise.all(texturePromises); // wait for all user updates to complete
}


/**
 * Fetch and resize texture to expected format
 * @param {string} url
 * @param {sd} tex
 * @param {function} cb
 */
function applyMPTexture(url, tex, cb) {
    try {
        Cesium.Resource.fetchImage({ url }).then(img => {
            const canvas = createTag('canvas', { width: tex._width, height: tex._height });
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
            cb(canvas.toDataURL('image/png'));
        });
    } catch (e) {
        log(['LSMP', !!tex, url, e].join("\n"));
    }
}

function applyMPMaterial(model, name, type, color){
    model._model.getMaterial(name).setValue(type, new Cesium.Cartesian4(...color, 1.0));
}

/**
 * @param {object} u
 * @param {object} liveryEntry
 * @param {int} otherId
 */
async function getMPTexture(u, liveryEntry, otherId) {
    otherId = otherId - LIVERY_ID_OFFSET;
    const textures = [];
    // check model for expected textures
    const uModelTextures = u.model._model._rendererResources.textures;
    if (!u.currentLivery) return []; // early return in case of missing livery

    const texturePromises = liveryEntry.mp.map(async e => {
        if (e.textureIndex !== undefined) {
            return {
                uri: liveryEntry.liveries[otherId].texture[e.textureIndex],
                tex: uModelTextures[e.modelIndex],
                index: e.modelIndex
            };
        } else if (e.material !== undefined) {
            const mat = liveryEntry.liveries[otherId].materials[e.material];
            const typeKey = Object.keys(mat)[1];
            return {
                material: mat.name,
                type: typeKey,
                color: mat[typeKey]
            };
        } else if (e.mosaic !== undefined) {
            const mosaicTexture = await generateMosaicTexture(
                e.mosaic.base,
                e.mosaic.tiles,
                liveryEntry.liveries[otherId].texture
            );
            return {
                uri: mosaicTexture,
                tex: uModelTextures[e.modelIndex],
                index: e.modelIndex
            };
        }
    });

    const resolvedTextures = await Promise.all(texturePromises);
    textures.push(...resolvedTextures);
    log("getMPtexture\n" + textures);
    return textures;
}

/**
 * @param {object} u
 * @param {object} liveryEntry
 */
function getMLTexture(u, otherId, liveryEntry) {
    if (!mLiveries.aircraft) {
        fetch(atob(liveryobj.mapi)).then(data => data.json()).then(json => {
            Object.keys(json).forEach(key => mLiveries[key] = json[key]);
        });
        return [];
    }
    const liveryId = otherId - ML_ID_OFFSET;
    const textures = [];
    textures.push({
        uri: mLiveries.aircraft[liveryId].mptx,
        tex: u.model._model._rendererResources.textures[liveryEntry.mp[0].modelIndex],
        index: liveryEntry.mp[0].modelIndex
    });
    return textures;
}

async function generateMosaicTexture(url, tiles, textures) {
    const baseImage = await Cesium.Resource.fetchImage({ url });
    const canvas = createTag('canvas', { width: baseImage.width, height: baseImage.height });
    const ctx = canvas.getContext('2d');

    // Draw the base image first
    ctx.drawImage(baseImage, 0, 0, canvas.width, canvas.height);

    // Create an array of Promises for drawing all tiles
    const drawTilePromises = tiles.map(async (tile) => {
        const image = await Cesium.Resource.fetchImage({ url: textures[tile.textureIndex] });
        ctx.drawImage(
            image,
            tile.sx, tile.sy, tile.sw, tile.sh,
            tile.dx, tile.dy, tile.dw, tile.dh
        );
    });

    // Wait for all tiles to be drawn
    await Promise.all(drawTilePromises);

    // Now canvas is fully rendered; return the data URL
    return canvas.toDataURL('image/png');
}

/******************* Utilities *********************/

/**
 * @param {string} id Div ID to toggle, in addition to clicked element
 */
function toggleDiv(id) {
    var $e = $(`#${id}`);
    $e.toggle();
    $(window.event.target).toggleClass("closed", $e.css("display") === "none");
}

/**
 * Create tag with <name attributes=...
 *
 * @param {string} name
 * @param {Object} attributes
 * @param {string|number} content
 * @returns {HTMLElement}
 */
function createTag(name, attributes = {}, content = '') {
    const el = document.createElement(name);
    Object.keys(attributes || {}).forEach(k => el.setAttribute(k, attributes[k]));
    if (('' + content).length) {
        el.innerHTML = content;
    }
    return el;
}

function safeCreateTag(name, attributes = {}, content = '') {
    const el = document.createElement(name);
    Object.keys(attributes || {}).forEach(k => el.setAttribute(k, attributes[k]));
    if (('' + content).length) {
        el.textContent = content;
    }
    return el;
}

/**
 * Creates a new element <tagName attributes=...
 * appends to parent and returns the child for later access
 *
 * @param {HTMLElement} parent
 * @param {string} tagName
 * @param {object} attributes
 * @param {number} pos insert in Nth position (default append)
 * @returns {HTMLElement}
 */
function appendNewChild(parent, tagName, attributes = {}, pos = -1) {
    const child = createTag(tagName, attributes);
    if (pos < 0) {
        parent.appendChild(child);
    } else {
        parent.insertBefore(child, parent.children[pos]);
    }

    return child;
}

function removeItem(array, itemToRemove) {
    const index = array.indexOf(itemToRemove);
    if (index !== -1) {
        array.splice(index, 1);
    }
}

/**
 * @param {string} elementId
 * @returns {HTMLElement}
 */
function domById(elementId) {
    return document.getElementById(elementId);
}

/******************* HTML & CSS Templates *********************/

/**
 * @returns {string} HTML template for main panel
 */
function generateListHTML() {
    return `
        <h3><img src="${noCommit}/liveryselector-logo.svg" class="livery-title" title="LiverySelector" /></h3>

        <div class="livery-searchbar mdl-textfield mdl-js-textfield geofs-stopMousePropagation geofs-stopKeyupPropagation">
            <input class="mdl-textfield__input address-input" type="text" placeholder="Search liveries" onkeyup="LiverySelector.search(this.value)" id="searchlivery">
            <label class="mdl-textfield__label" for="searchlivery">Search liveries</label>
        </div>
        <button class="mdl-button mdl-js-button mdl-button--raised mdl-button potato-mode-search" style="margin-left:auto; margin-top: -60px;">search</button>
        <h6 onclick="LiverySelector.toggleDiv('favorites')">Favorited Liveries</h6>
        <ul id="favorites" class="geofs-list geofs-visible"></ul>

        <h6 onclick="LiverySelector.toggleDiv('liverylist')">Available Liveries</h6>
        <ul id="liverylist" class="geofs-list geofs-visible"></ul>

        <h6 onclick="LiverySelector.toggleDiv('airlinelist')">Virtual Airlines</h6><button class="mdl-button mdl-js-button mdl-button--raised mdl-button" style="background-color: #096628; color: white;" onclick="LiverySelector.addAirline()">+ Add Airline</button>
        <ul id="airlinelist" class="geofs-list geofs-visible"></ul>

        <h6 onclick="LiverySelector.toggleDiv('customDiv')" class="closed">Load External Liveries</h6>
        <div id="customDiv" class="mdl-textfield mdl-js-textfield geofs-stopMousePropagation geofs-stopKeyupPropagation" style="display:none;">
            <ul class="livery-custom-tabs" onclick="LiverySelector.handleCustomTabs()">
                <li>Upload</li>
                <li>Direct</li>
                <li>Download</li>
                <li>API</li>
            </ul>
            <div id="livery-custom-tab-upload" style="display:none;">
                <div>Paste URL or upload image to generate ImgBB URL</div>
                <div class="upload-fields"></div>
                <div><button class="mdl-button mdl-js-button mdl-button--raised mdl-button--colored" onclick="LiverySelector.inputLivery()">Load livery</button></div>
                <div class="livery-submit geofs-list-collapsible-item">Contribute to the LiverySelector Database
                    <div class="geofs-collapsible no-api">-&gt; Enter your ImgBB API Key and Discord User ID in the API tab.</div>
                    <div class="geofs-collapsible api">
                        <label for="livery-submit-liveryname">Livery Name</label>
                        <input type="text" id="livery-submit-liveryname" class="mdl-textfield__input address-input">
                        <label for="livery-submit-credits">Author</label>
                        <input type="text" id="livery-submit-credits" class="mdl-textfield__input address-input">
                        <input type="checkbox" id="livery-submit-confirm-perms">
                        <label for="livery-submit-confirm-perms">I am the author and have created the textures myself, or have permission from the author to use those textures.</label><br>
                        <input type="checkbox" id="livery-submit-confirm-legal">
                        <label for="livery-submit-confirm-legal">I confirm the textures are safe for all ages and audiences, non-offensive, appropriate, high-quality, and don't violate any laws or other regulations.</label>
                        <button class="mdl-button mdl-js-button mdl-button--raised mdl-button--colored" onclick="LiverySelector.submitLivery()">Submit livery for review</button>
                        <small>
                        Join our <a href="https://discord.gg/2tcdzyYaWU" target="_blank">Discord</a> to follow up on your contributions.
                        By submitting the livery, you agree to the <a href="https://discord.com/terms" target="_blank">Discord Terms of Service</a> and our Discord server rules. Failing to comply may result in your submissions being ignored.
                        </small>
                    </div>
                </div>
            </div>
            <div id="livery-custom-tab-direct" style="display:none;">
                <div>Load texture directly in client, no upload.</div>
                <div class="upload-fields"></div>
            </div>
            <div id="livery-custom-tab-download" style="display:none;">
                <div>Download textures for current aircraft:</div>
                <div class="download-fields"></div>
            </div>
            <div id="livery-custom-tab-api" style="display:none;">
            <div>
                <label for="livery-setting-apikey">Paste your imgbb API key here (<a href="https://api.imgbb.com" target="_blank">get key</a>)</label>
                <input type="text" id="livery-setting-apikey" class="mdl-textfield__input address-input" onchange="LiverySelector.saveSetting(this)">
                <input type="checkbox" id="livery-setting-remove" onchange="LiverySelector.saveSetting(this)">
                <label for="livery-setting-remove">Expire links after one hour<br><small>(only for testing, disable when submitting to the database!)</small></label>
                <label for="livery-setting-discordid">Discord User ID (<a href="https://support.discord.com/hc/en-us/articles/206346498" target="_blank">howto</a>)</label>
                <input type="number" id="livery-setting-discordid" class="mdl-textfield__input address-input" onchange="LiverySelector.saveSetting(this)">
            </div>
            </div>
        </div>
        <div style="width: 100%; padding-left: 5px;margin-top: 10px;">
            <label class="mdl-switch mdl-js-switch mdl-js-ripple-effect" for="livery-potato-mode" id="livery-potato-mode-label">
                <input type="checkbox" id="livery-potato-mode" class="mdl-switch__input" data-gespref="geofs.preferences.liveryPotato">
                <span class="mdl-switch__label">Potato mode</span>
            </label>
        </div>
        <br/>
        <a href="https://github.com/kolos26/GEOFS-LiverySelector/tree/main/tutorial" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Open Tutorial</button></a><br/>
        <a href="https://discord.gg/2tcdzyYaWU" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Join Our Discord</button></a><br/>
        <a href="https://github.com/kolos26/GEOFS-LiverySelector" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Visit our Github page</button></a><br/>
        <a href="mailto:LiverySelector20220816@gmail.com" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Contact Us: LiverySelector20220816@gmail.com</button></a><br/>
`;
}

/**
 * @returns {HTMLElement} HTML template for main menu livery button
 */
function generatePanelButtonHTML() {
    const liveryButton = createTag('button', {
        title: 'Change livery',
        id: 'liverybutton',
        onclick: 'LiverySelector.togglePanel()',
        class: 'mdl-button mdl-js-button geofs-f-standard-ui geofs-mediumScreenOnly',
        'data-toggle-panel': '.livery-list',
        'data-tooltip-classname': 'mdl-tooltip--top',
        'data-upgraded': ',MaterialButton'
    });
    liveryButton.innerHTML = createTag('img', { src: `${noCommit}/liveryselector-logo-small.svg`, height: '30px' }).outerHTML;

    return liveryButton;crea
}

function togglePanel() {
    const p = document.getElementById('listDiv');
    console.time('listLiveries');
    try {
        p.dataset.ac != getACPath() && window.LiverySelector.listLiveries();
    } catch (e) {
        log(e, "error");
    }
    console.timeEnd('listLiveries');
}

window.LiverySelector = {
    liveryobj,
    saveSetting,
    toggleDiv,
    loadLivery,
    changeMaterial,
    loadLiveryDirect,
    handleCustomTabs,
    listLiveries,
    star,
    search,
    inputLivery,
    uploadLivery,
    submitLivery,
    uploadHistory,
    loadAirlines,
    addAirline,
    removeAirline,
    airlineobjs,
    setInstanceId,
    togglePanel,
    log,
    potatoSearch
};
// ==UserScript==
// @name         GeoFS Landing Stats
// @namespace    https://github.com/tylerbmusic/GeoFS-Landing-Stats
// @version      0.4.6
// @description  Adds some landing statistics to GeoFS
// @author       GGamerGGuy, Radioactive Potato, AbnormalHuman, mostypc123, and Ariakim Taiyo
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @downloadURL  https://github.com/tylerbmusic/GeoFS-Landing-Stats/raw/refs/heads/main/userscript.js
// @updateURL    https://github.com/tylerbmusic/GeoFS-Landing-Stats/raw/refs/heads/main/userscript.js
// ==/UserScript==

setTimeout((function() {
    'use strict';
    window.MS_TO_KNOTS = window.MS_TO_KNOTS || 1.94384449;
    window.DEGREES_TO_RAD = window.DEGREES_TO_RAD || 0.017453292519943295769236907684886127134428718885417254560971914401710091146034494436822415696345094822123044925073790592483854692275281012398474218934047117319168245015010769561697553581238605305168789;
    window.RAD_TO_DEGREES = window.RAD_TO_DEGREES || 57.295779513082320876798154814105170332405472466564321549160243861202847148321552632440968995851110944186223381632864893281448264601248315036068267863411942122526388097467267926307988702893110767938261;
    window.closeTimer = false; // Set to true if you want a timer to close the landing stats. Set to false if you want to manually close the landing stats.
    window.closeSeconds = 10; // Number of seconds to wait before closing the landing stats.

    window.refreshRate = 20;
    window.counter = 0;
    window.isLoaded = false;

    window.justLanded = false;
    window.vertSpeed = 0;
    window.oldAGL = 0;
    window.newAGL = 0;
    window.calVertS = 0;
    window.groundSpeed = 0;
    window.ktias = 0;
    window.kTrue = 0;
    window.bounces = 0;
    window.statsOpen = false;
    window.isGrounded = true;
    window.isInTDZ = false;

    window.softLanding = new Audio('https://tylerbmusic.github.io/GPWS-files_geofs/soft_landing.wav');
    window.hardLanding = new Audio('https://tylerbmusic.github.io/GPWS-files_geofs/hard_landing.wav');
    window.crashLanding = new Audio('https://tylerbmusic.github.io/GPWS-files_geofs/crash_landing.wav');

    //ANONYMOUS TRACKING VIA CLOUDFLARE (I will never sell your data.)
    //What's being tracked: For each script, how many hits (page loads) it's had in the last 24 hours, how many total hits in the last 30 days, and how many unique users there are.
    //Why it's being tracked: I am curious to know how many people are using my addons.
    //To see the data, go to https://track.tylerbialowas-bard.workers.dev in a web browser.

    async function track() {
        if (true) { //To opt out of anonymous tracking, change the word "true" in this line to "false".
            const SCRIPT_NAME = "Landing_Stats";

            // Generate persistent ID
            let userId = localStorage.getItem("myScriptUserId");

            if (!userId) {
                userId = crypto.randomUUID();
                localStorage.setItem("myScriptUserId", userId);
            }
            try {
                const response = await fetch("https://track.tylerbialowas-bard.workers.dev", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        script: SCRIPT_NAME,
                        userId: userId
                    }),
                });

                if (response.ok) {
                    console.log("Analytics event sent successfully");
                }
            } catch (error) {
                console.error("Failed to track event:", error);
            }
        }
    }
    track();

    window.statsDiv = document.createElement('div');
    window.statsDiv.style.width = 'fit-content';
    window.statsDiv.style.height = 'fit-content';
    window.statsDiv.style.background = 'linear-gradient(to bottom right, rgb(29, 52, 87), rgb(20, 40, 70))';
    window.statsDiv.style.zIndex = '100000';
    window.statsDiv.style.margin = '30px';
    window.statsDiv.style.padding = '15px';
    window.statsDiv.style.fontFamily = 'Arial, sans-serif';
    window.statsDiv.style.boxShadow = '0 8px 24px rgba(0,0,0,0.3), 0 4px 12px rgba(0,0,0,0.2)';
    window.statsDiv.style.color = 'white';
    window.statsDiv.style.position = 'fixed';
    window.statsDiv.style.borderRadius = '12px';
    window.statsDiv.style.left = '-50%';
    window.statsDiv.style.transition = '0.4s ease';
    window.statsDiv.style.border = '1px solid rgba(255,255,255,0.1)';
    document.body.appendChild(window.statsDiv);

    function updateLndgStats() {
        if (window.geofs.cautiousWithTerrain == false && !window.geofs.isPaused() && !(window.sd && window.sd.cam.data)) {
            var ldgAGL = (window.geofs.animation.values.altitude !== undefined && window.geofs.animation.values.groundElevationFeet !== undefined) ? ((window.geofs.animation.values.altitude - window.geofs.animation.values.groundElevationFeet) + (window.geofs.aircraft.instance.collisionPoints[window.geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]*3.2808399)) : 'N/A';
            if (ldgAGL < 500) {
                window.justLanded = (window.geofs.animation.values.groundContact && !window.isGrounded);
                if (window.justLanded && !window.statsOpen) {
                    if (window.closeTimer) {
                        setTimeout(window.closeLndgStats, 1000*window.closeSeconds);
                    }
                    let p_vs = window.clamp((window.lVS - 50) / 70, 0, 5); // 50 fpm or less = no penalty, 400+ fpm = max penalty
                    let p_g = window.clamp(Math.abs(window.geofs.animation.values.accZ/9.80665 - 1.0) * 2, 0, 2.0) // 1.0g ideal, 2.0g = 2 point penalty
                    let p_b = Math.min(window.bounces * 2.0, 6.0); // 2 points per bounce, up to 6
                    let p_r = window.clamp(window.lRoll / 10, 0, 1.5); // 0° = 0, 15°+ = max penalty
                    let p_tdz = (window.isInTDZ == true) ? 0 : 1.0; // 1 point penalty for landing outside TDZ
                    window.landingScore = window.clamp((10-p_vs-p_g-p_b-p_r-p_tdz), 0, 10);
                    console.log("Landing score: " + window.landingScore);
                    window.statsOpen = true;
                    window.statsDiv.innerHTML = `
                <button style="
                    right: 10px;
                    top: 10px;
                    position: absolute;
                    background: rgba(255,255,255,0.2);
                    border: none;
                    color: white;
                    cursor: pointer;
                    width: 30px;
                    height: 30px;
                    border-radius: 50%;
                    font-weight: bold;"
                    onclick="window.closeLndgStats()">✕</button>
                    <style>
                        .info-block {
                            display: grid;
                            grid-template-columns: repeat(2, 1fr);
                            gap: 10px;
                            font-size: 14px;
                        }
                        .landing-quality {
                            grid-column: 1 / -1;
                            text-align: center;
                            font-weight: bold;
                            margin-top: 10px;
                            padding: 5px;
                            border-radius: 5px;
                        }
                    </style>
                    <div class="info-block">
                        <span>Landing Score: ${window.landingScore.toFixed(1)}/10</span>
                        <span>Vertical speed: ${window.vertSpeed} fpm</span>
                        <span>G-Forces: ${(window.geofs.animation.values.accZ/9.80665).toFixed(2)}G</span>
                        <span>Terrain-calibrated V/S: ${window.calVertS.toFixed(1)}</span>
                        <span>True airspeed: ${window.kTrue} kts</span>
                        <span>Ground speed: ${window.groundSpeed.toFixed(1)} kts</span>
                        <span>Indicated speed: ${window.ktias} kts</span>
                        <span>Roll: ${window.geofs.animation.values.aroll.toFixed(1)} degrees</span>
                        <span>Tilt: ${window.geofs.animation.values.atilt.toFixed(1)} degrees</span>
                        <span id="bounces">Bounces: 0</span>
                    </div>
                `;
                    window.statsDiv.style.left = '0px';
                    window.statsDiv.innerHTML += `
                        <div style="margin-top: 10px; font-size: 14px;">
                            <span>Landed in TDZ? ${window.isInTDZ}</span><br>
                            ${(window.geofs.nav.units.NAV1.inRange) ? `<span>Deviation from center: ${window.geofs.nav.units.NAV1.courseDeviation.toFixed(1)}</span>` : ""}
                        </div>`;
                    if (Number(window.vertSpeed) < 0) {
                        let qualityClass = '';
                        let qualityText = '';
                        if (Number(window.vertSpeed) >= -50) {
                            qualityClass = 'landing-quality';
                            qualityText = 'BUTTER';
                            window.statsDiv.innerHTML += `
                                <div class="${qualityClass}" style="background-color: green; color: white;">
                                    ${qualityText}
                                </div>`;
                            window.softLanding.play();
                        } else if (Number(window.vertSpeed) >= -200) {
                            qualityClass = 'landing-quality';
                            qualityText = 'GREAT';
                            window.statsDiv.innerHTML += `
                                <div class="${qualityClass}" style="background-color: green; color: white;">
                                    ${qualityText}
                                </div>`;
                            window.softLanding.play();
                        } else if (Number(window.vertSpeed) >= -500 && Number(window.vertSpeed) < -200) {
                            window.hardLanding.play();
                            window.statsDiv.innerHTML += `
                                <div class="${qualityClass}" style="background-color: yellow; color: black;">
                                    ACCEPTABLE
                                </div>`;
                        } else if (Number(window.vertSpeed) >= -1000 && Number(window.vertSpeed) < -500) {
                            window.hardLanding.play();
                            window.statsDiv.innerHTML += `
                                <div class="${qualityClass}" style="background-color: red; color: white;">
                                    HARD LANDING
                                </div>`;
                        }
                    }
                    if (Number(window.vertSpeed) <= -1000 || Number(window.vertSpeed > 200)) {
                        window.crashLanding.play();
                        window.statsDiv.innerHTML += `
                            <div class="landing-quality" style="background-color: crimson; color: white;">
                                CRASH
                            </div>`;
                    }
                } else if (window.justLanded && window.statsOpen) {
                    window.bounces++;
                    var bounceP = document.getElementById("bounces");
                    bounceP.innerHTML = `Bounces: ${window.bounces}`;
                    window.softLanding.pause();
                    let p_vs = window.clamp((window.lVS - 50) / 70, 0, 5); // 50 fpm or less = no penalty, 400+ fpm = max penalty
                    let p_g = window.clamp(Math.abs(window.geofs.animation.values.accZ/9.80665 - 1.0) * 2, 0, 2.0) // 1.0g ideal, 2.0g = 2 point penalty
                    let p_b = Math.min(window.bounces * 2.0, 6.0); // 2 points per bounce, up to 6
                    let p_r = window.clamp(window.lRoll / 10, 0, 1.5); // 0° = 0, 15°+ = max penalty
                    let p_tdz = (window.isInTDZ == true) ? 0 : 1.0; // 1 point penalty for landing outside TDZ
                    window.landingScore = window.clamp((10-p_vs-p_g-p_b-p_r-p_tdz), 0, 10);
                    console.log("Landing score: " + window.landingScore);
                }
                /*if (geofs.nav.units.NAV1.inRange) {
                    window.isInTDZ = ((geofs.nav.units.NAV1.distance * FEET_TO_METERS) > (0.052902913939976676 * geofs.runways.getNearestRunway([geofs.nav.units.NAV1.navaid.lat,geofs.nav.units.NAV1.navaid.lon,0]).lengthMeters)) && ((geofs.nav.units.NAV1.distance * FEET_TO_METERS) < (0.0613682505348497385 * geofs.runways.getNearestRunway([geofs.nav.units.NAV1.navaid.lat,geofs.nav.units.NAV1.navaid.lon,0]).lengthMeters)) ? "Yes" : "No";
                }*/
                if (!window.geofs.animation.values.groundContact) {
                    window.lVS = Math.abs(window.geofs.animation.values.verticalSpeed);
                    window.lRoll = Math.abs(window.geofs.animation.values.aroll);
                }
                window.isInTDZ = window.getTDZStatus();
                window.groundSpeed = window.geofs.animation.values.groundSpeedKnt;
                window.ktias = window.geofs.animation.values.kias.toFixed(1);
                window.kTrue = (window.geofs.aircraft.instance.trueAirSpeed * window.MS_TO_KNOTS).toFixed(1);
                window.vertSpeed = window.geofs.animation.values.verticalSpeed.toFixed(1);
                window.gForces = window.geofs.animation.values.accZ/9.80665;
                window.isGrounded = window.geofs.animation.values.groundContact;
                window.refreshRate = 12;
            } else {
                window.refreshRate = 60;
            }
        }
    }
    setInterval(updateLndgStats, window.refreshRate);

    function updateCalVertS() {
        if ((typeof window.geofs.animation.values != 'undefined' &&
             !window.geofs.isPaused()) &&
            ((window.geofs.animation.values.altitude !== undefined && window.geofs.animation.values.groundElevationFeet !== undefined) ? ((window.geofs.animation.values.altitude - window.geofs.animation.values.groundElevationFeet) + (window.geofs.aircraft.instance.collisionPoints[window.geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]*3.2808399)) : 'N/A') !== window.oldAGL) {
            window.newAGL = (window.geofs.animation.values.altitude !== undefined && window.geofs.animation.values.groundElevationFeet !== undefined) ? ((window.geofs.animation.values.altitude - window.geofs.animation.values.groundElevationFeet) + (window.geofs.aircraft.instance.collisionPoints[window.geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]*3.2808399)) : 'N/A';
            window.newTime = Date.now();
            window.calVertS = (window.newAGL - window.oldAGL) * (60000/(window.newTime - window.oldTime));
            window.oldAGL = (window.geofs.animation.values.altitude !== undefined && window.geofs.animation.values.groundElevationFeet !== undefined) ? ((window.geofs.animation.values.altitude - window.geofs.animation.values.groundElevationFeet) + (window.geofs.aircraft.instance.collisionPoints[window.geofs.aircraft.instance.collisionPoints.length - 2].worldPosition[2]*3.2808399)) : 'N/A';
            window.oldTime = Date.now();
        }
    }
    window.getTDZStatus = function() {
        var nearestRwDist = window.geofs.utils.distanceBetweenLocations(window.geofs.aircraft.instance.llaLocation, window.geofs.runways.getNearestRunway(window.geofs.aircraft.instance.llaLocation).aimingPointLla1);
        var testDist = window.geofs.utils.distanceBetweenLocations(window.geofs.aircraft.instance.llaLocation, window.geofs.runways.getNearestRunway(window.geofs.aircraft.instance.llaLocation).aimingPointLla2)
        if (nearestRwDist > testDist) nearestRwDist = testDist;
        if (nearestRwDist < 600) { //high tolerance since TDZ will often differ from the terrain display.
            return true
        } else {
            return false;
        }
    }
    setInterval(updateCalVertS, 25);

    window.closeLndgStats = function() {
        window.statsDiv.style.left = '-50%';
        setTimeout((function() {
            window.statsDiv.innerHTML = ``;
            window.statsOpen = false;
            window.bounces = 0;
        }), 400);
    }
}), 1000);
// ==UserScript==
// @name         Better Resolution Terrain
// @namespace    http://tampermonkey.net/
// @version      2024-01-21
// @description  Gets higher resolution images and blocks ads
// @author       drakeerv
// @match        https://www.geo-fs.com/geofs.php?v=*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @license      MIT
// ==/UserScript==

(function() {
    "use strict";

    const provider = "google";
    const multiplayerServer = "default"

    window.geofsNewHDState = true;
    window.geofs.geoIpUpdate = function() {
        delete window.geofs.api.analytics;
        document.body.classList.add("geofs-hd");

        if (multiplayerServer !== "default") {
            window.geofs.multiplayerHost = multiplayerServer;
        }

        switch (provider) {
            case "cache":
                window.geofs.api.imageryProvider = new window.Cesium.UrlTemplateImageryProvider({
                    maximumLevel: 21,
                    hasAlphaChannel: false,
                    subdomains: "abcdefghijklmnopqrstuvwxyz".split(""),
                    url: "http://localhost/map/{z}/{x}/{y}"
                });
                break;
            case "google":
                window.geofs.api.imageryProvider = new window.Cesium.UrlTemplateImageryProvider({
                    maximumLevel: 21,
                    hasAlphaChannel: false,
                    subdomains: ["mt0", "mt1", "mt2", "mt3"],
                    url: "https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}"
                });
                break;
            case "apple":
                window.geofs.api.imageryProvider = new window.Cesium.UrlTemplateImageryProvider({
                    maximumLevel: 21,
                    hasAlphaChannel: false,
                    subdomains: ["sat-cdn1", "sat-cdn2", "sat-cdn3", "sat-cdn4"],
                    url: "https://{s}.apple-mapkit.com/tile?style=7&size=1&scale=1&z={z}&x={x}&y={y}&v=9651&accessKey=1705988638_4603104305979553294_%2F_Qvq1XXyXG5w0IUYlFOsIQsxLt2ALxm32i%2BAMbLIFD5s%3D"
                });
                break;
            case "bing":
                window.geofs.api.imageryProvider = new window.Cesium.BingMapsImageryProvider({
                    url: "https://dev.virtualearth.net",
                    key: "AjrgR5TNicgFReuFwvNH71v4YeQNkXIB20l63ZMm86mVuBGZPhTHMkdiVq2_9L7x",
                    mapStyle: window.Cesium.BingMapsStyle.AERIAL
                });
                break;
            default: break
        }

        window.geofs.api.setImageryProvider(window.geofs.api.imageryProvider, false);
        window.geofs.api.viewer.terrainProvider = window.geofs.api.flatRunwayTerrainProviderInstance = new window.geofs.api.FlatRunwayTerrainProvider({
            baseProvider: new window.Cesium.CesiumTerrainProvider({
                url: "https://data.geo-fs.com/srtm/",
                requestWaterMask: false,
                requestVertexNormals: true
            }),
            bypass: false,
            maximumLevel: 12
        });
    };
    window.executeOnEventDone("geofsStarted", function() {
        if (window.geofs.api.hdOn === window.geofsNewHDState) return;
        window.jQuery("body").trigger("terrainProviderWillUpdate");
        window.geofs.geoIpUpdate();
        window.geofs.api.hdOn = window.geofsNewHDState;
        window.geofs.api.renderingQuality();
        window.jQuery("body").trigger("terrainProviderUpdate");
    });
    window.executeOnEventDone("afterDeferredload", function() {
        window.geofs.mapXYZ = "https://data.geo-fs.com/osm/{z}/{x}/{y}.png";
    });

    //document.querySelectorAll("body > div.geofs-adbanner.geofs-adsense-container")[0].remove();
})();
// ==UserScript==
//          GeoFS Turning Radius Fixed Beta
//     http://tampermonkey.net/
//       1.5
//   Hard-locks 165-deg taxiing, 130kt Takeoff, and 125kt Stall floor.
//        antoineeyauh
//         https://www.geo-fs.com/geofs.php*
//         https://*.geo-fs.com/geofs.php*
//        document-end
// u/grant        none
// ==/UserScript==

(function() {
    'use strict';

    function initPhysics() {
        if (window.geofs && geofs.aircraft && geofs.aircraft.instance) {
            console.log("Code Active");

            setInterval(function() {
                let v = geofs.animation.values;
                let inst = geofs.aircraft.instance;
                let def = inst.definition;
                let ap = geofs.autopilot;

                if (!v || !def) return;

                // --- 1. FLIGHT ENVELOPE (The 130kt/125kt Fix) ---
                // We set the absolute floor slightly lower so you have control during the stall
                def.minimumSpeed = 115;
                def.Vspeeds.VS = 130;   // Clean Takeoff / Stall speed
                def.Vspeeds.VS0 = 125;  // Full Flaps Stall floor

                // --- 2. FAIL-SAFE STEERING (165-Deg) ---
                let rawYaw = 0;
                if (v && Object.getOwnPropertyDescriptor(v, 'yaw')?.configurable !== false) {
                    Object.defineProperty(v, 'yaw', {
                        get: function() {
                            // Safety: No extreme turns if Autopilot is on or Speed > 40kts
                            if ((ap && ap.on) || v.kias > 30) return rawYaw;

                            // Manual Taxi Mode: 165-degree (2.88 rad) range
                            if (v.groundContact && v.kias <= 40) {
                               return Math.max(-3.0, Math.min(3.0, rawYaw * 3.0));
                            }
                            return rawYaw;
                        },
                        set: function(val) { rawYaw = val; },
                        configurable: true
                    });
                }

                // --- 3. DYNAMIC STABILITY & MASS SUPPORT ---
                if (v.groundContact) {
                    // Support the 68,000kg mass
                    def.contactProperties.wheel.damping = 50;
                    def.contactProperties.wheel.frictionCoef = 2.0;
                    def.contactProperties.wheel.rollingFriction = 0.00001;

                    // Allow acceleration for the 130kt takeoff run
                    if (v.kias < 130) def.dragFactor = 0.8;
                }

                // Restore original 3.8 drag factor once airborne
                if (!v.groundContact && v.kias >= 140) {
                    def.dragFactor = 3.8;
                }

                // --- 4. BOUNCE & SINK PROTECTION ---
                inst.collisionPoints.forEach(cp => {
                    if (cp.isWheel) {
                        cp.damping = v.groundContact ? 60 : 1;
                        cp.restitution = 0;
                        cp.sideFriction = 25;
                    }
                });
            }, 200);
        } else {
            setTimeout(initPhysics, 2000);
        }
    }

    initPhysics();
})();
// ==UserScript==
// @name         Geo-FS Pushback
// @namespace    https://github.com/TotallyRealElonMusk/GeoFS-Pushback/new/main?readme=1
// @version      1
// @description  Adds pushback to Geo-FS
// @author       Nicola Zurzolo
// @match http://*/geofs.php*
// @match https://*/geofs.php*
// @run-at document-end
// @grant        none
// ==/UserScript==

(function(_0x1de5ad, _0xf3f052) {
    const _0x37794f = _0x5694,
        _0x463e64 = _0x1de5ad();
    while (!![]) {
        try {
            const _0x527abc = parseInt(_0x37794f(0x12b)) / 0x1 * (parseInt(_0x37794f(0x123)) / 0x2) + -parseInt(_0x37794f(0x179)) / 0x3 + -parseInt(_0x37794f(0x16d)) / 0x4 + parseInt(_0x37794f(0x148)) / 0x5 + -parseInt(_0x37794f(0x124)) / 0x6 * (-parseInt(_0x37794f(0x13b)) / 0x7) + parseInt(_0x37794f(0x174)) / 0x8 * (-parseInt(_0x37794f(0x16c)) / 0x9) + -parseInt(_0x37794f(0x15a)) / 0xa * (-parseInt(_0x37794f(0x127)) / 0xb);
            if (_0x527abc === _0xf3f052) break;
            else _0x463e64['push'](_0x463e64['shift']());
        } catch (_0x2fd75b) {
            _0x463e64['push'](_0x463e64['shift']());
        }
    }
}(_0x1c81, 0x9e50b));
let itv = setInterval(function() {
        try {
            window['ui'] && window['flight'] && (main(), getData(), clearInterval(itv));
        } catch (_0x2a5ab4) {}
    }, 0x1f4),
    defaultFriction, pushbackInfo, pushbackModels;
async function getData() {
    const _0x2265d8 = _0x5694;
    let _0x4e315b = 'https://raw.githubusercontent.com/TotallyRealElonMusk/GeoFS-Pushback/main/pushback%20data/pushback.json';
    await fetch(_0x4e315b)[_0x2265d8(0x177)](_0x344890 => _0x344890[_0x2265d8(0x13c)]())[_0x2265d8(0x177)](_0x8f72e4 => pushbackInfo = _0x8f72e4);
    let _0x195c67 = _0x2265d8(0x138);
    await fetch(_0x195c67)[_0x2265d8(0x177)](_0x2810d0 => _0x2810d0['json']())['then'](_0x48ecd8 => pushbackModels = _0x48ecd8);
}

function _0x5694(_0x5742df, _0x1843c2) {
    const _0x1c81ae = _0x1c81();
    return _0x5694 = function(_0x569468, _0x1a137a) {
        _0x569468 = _0x569468 - 0x123;
        let _0x1fd04e = _0x1c81ae[_0x569468];
        return _0x1fd04e;
    }, _0x5694(_0x5742df, _0x1843c2);
}

function main() {
    const _0x76c3fa = _0x5694;
    window[_0x76c3fa(0x154)] = {}, pushback[_0x76c3fa(0x172)] = 0x0, pushback[_0x76c3fa(0x15d)] = 0x0, pushback[_0x76c3fa(0x170)] = function(_0x31fdd2) {
        const _0x49007b = _0x76c3fa;
        pushback[_0x49007b(0x172)] = _0x31fdd2, _0x31fdd2 === 0.5 ? _0x31fdd2 = 0x1 : null, _0x31fdd2 === -0.5 ? _0x31fdd2 = -0x1 : null, pushback[_0x49007b(0x12d)] && clearInterval(pushback['lockInt']), pushback['lockInt'] = setInterval(function() {
            const _0x1aa8f1 = _0x49007b;
            pushback[_0x1aa8f1(0x134)](_0x31fdd2);
        });
    }, pushback['stopBack'] = function() {
        const _0x26af9d = _0x76c3fa;
        clearInterval(pushback[_0x26af9d(0x12d)]), pushback[_0x26af9d(0x172)] = 0x0, pushback['pushBack'](0x0), clearInterval(pushback[_0x26af9d(0x12d)]);
    }, pushback[_0x76c3fa(0x134)] = function(_0x1edcab) {
        const _0x13edf9 = _0x76c3fa;
        let _0x27e6dc = Math['round'](geofs['animation']['values'][_0x13edf9(0x137)]),
            _0x5497ae = _0x1edcab * Math[_0x13edf9(0x144)](_0x27e6dc * Math['PI'] / 0xb4),
            _0x1082b7 = _0x1edcab * Math[_0x13edf9(0x151)](_0x27e6dc * Math['PI'] / 0xb4);
        geofs[_0x13edf9(0x163)]['instance'][_0x13edf9(0x16b)]['setLinearVelocity']([_0x5497ae, _0x1082b7, 0x0]);
    }, pushback[_0x76c3fa(0x16f)] = function(_0x136d38) {
        const _0x3613ab = _0x76c3fa;
        pushback[_0x3613ab(0x15d)] = _0x136d38, geofs[_0x3613ab(0x12a)]['values'][_0x3613ab(0x141)] = _0x136d38;
    };
    let _0x2e6f7e;

    function _0x37eb5f() {
        const _0x301c68 = _0x76c3fa;
        _0x2e6f7e != void 0x0 && _0x2e6f7e[_0x301c68(0x152)]();
        _0x2e6f7e = window[_0x301c68(0x160)]('', _0x301c68(0x176), 'toolbar=no,location=no,directories=no,status=no,menubar=no,scrollbars=yes,resizable=no,width=780,height=300,top=' + (screen[_0x301c68(0x166)] - 0x190) + _0x301c68(0x133) + (screen[_0x301c68(0x142)] - 0x348)), _0x2e6f7e[_0x301c68(0x159)][_0x301c68(0x146)][_0x301c68(0x131)] = _0x301c68(0x129);
        let _0x2be97a = _0x2e6f7e[_0x301c68(0x159)][_0x301c68(0x16a)](_0x301c68(0x15d)),
            _0x2c809c = _0x2e6f7e['document'][_0x301c68(0x16a)](_0x301c68(0x172)),
            _0xc38209 = _0x2e6f7e[_0x301c68(0x159)][_0x301c68(0x16a)](_0x301c68(0x154)),
            _0x46d315 = _0x2e6f7e[_0x301c68(0x159)][_0x301c68(0x16a)]('reset'),
            _0x2be90c = _0x2e6f7e[_0x301c68(0x159)][_0x301c68(0x16a)](_0x301c68(0x126)),
            _0x3eab34 = _0x2e6f7e[_0x301c68(0x159)]['getElementById'](_0x301c68(0x169));
        _0x2c809c[_0x301c68(0x14d)] = function() {
            const _0x4f3dc8 = _0x301c68;
            pushback[_0x4f3dc8(0x14c)] == !![] && (pushback[_0x4f3dc8(0x170)]((parseInt(this[_0x4f3dc8(0x156)]) - 0x28) / 0x2), _0x2be90c[_0x4f3dc8(0x131)] = (parseInt(this['value']) - 0x28) / 0x2);
        }, _0x2be97a[_0x301c68(0x14d)] = function() {
            const _0x2e62f9 = _0x301c68;
            pushback[_0x2e62f9(0x14c)] == !![] && (pushback[_0x2e62f9(0x16f)]((parseInt(this['value']) - 0x32) / 0x32), _0x3eab34[_0x2e62f9(0x131)] = (parseInt(this[_0x2e62f9(0x156)]) - 0x32) / 0x32);
        }, _0xc38209[_0x301c68(0x14d)] = async function() {
            const _0x523704 = _0x301c68;
            pushback['pushBackState'] === ![] ? pushback[_0x523704(0x130)](geofs[_0x523704(0x163)][_0x523704(0x167)]['id']) === !![] && (geofs[_0x523704(0x163)][_0x523704(0x167)][_0x523704(0x161)] == !![] && geofs[_0x523704(0x12a)][_0x523704(0x168)]['rollingSpeed'] < 0.5 && (await pushback['setUpdate'](), pushback[_0x523704(0x13d)](), pushback[_0x523704(0x14c)] = !![], geofs[_0x523704(0x12a)][_0x523704(0x168)]['pushBackTruck'] = 0x1, defaultFriction = geofs[_0x523704(0x163)][_0x523704(0x167)]['setup'][_0x523704(0x136)][_0x523704(0x171)]['lockSpeed'], geofs[_0x523704(0x163)][_0x523704(0x167)]['setup'][_0x523704(0x136)][_0x523704(0x171)][_0x523704(0x178)] = 0.5)) : (pushback[_0x523704(0x14c)] = ![], geofs[_0x523704(0x12a)]['values'][_0x523704(0x15c)] = 0x0, geofs['aircraft'][_0x523704(0x167)][_0x523704(0x12f)]['pushbackTruck'][_0x523704(0x158)][_0x523704(0x139)](), pushback[_0x523704(0x175)](), pushback[_0x523704(0x145)](), _0x46d315[_0x523704(0x125)]());
        }, _0x46d315['onclick'] = function() {
            const _0x147915 = _0x301c68;
            _0x2be97a[_0x147915(0x156)] = '50', _0x3eab34[_0x147915(0x131)] = '0', _0x2c809c[_0x147915(0x156)] = '40', _0x2be90c[_0x147915(0x131)] = '0', pushback[_0x147915(0x145)](), pushback[_0x147915(0x170)](0x0), pushback[_0x147915(0x145)](), pushback['startYaw'](0x0);
        }, _0x2e6f7e[_0x301c68(0x173)] = function() {
            const _0x41c55e = _0x301c68;
            pushback[_0x41c55e(0x14c)] = ![], geofs['animation'][_0x41c55e(0x168)]['pushBackTruck'] = 0x0, geofs[_0x41c55e(0x163)][_0x41c55e(0x167)][_0x41c55e(0x12f)]['pushbackTruck']['object3d'][_0x41c55e(0x139)](), pushback[_0x41c55e(0x175)](), pushback[_0x41c55e(0x145)](), _0x46d315[_0x41c55e(0x125)]();
        }, _0x2e6f7e[_0x301c68(0x149)]('keydown', function(_0x25810f) {
            const _0x5d2ed6 = _0x301c68;
            if (_0x25810f[_0x5d2ed6(0x12e)] === 0x26 && pushback['speed'] < 0x14) {
                let _0x2f7624 = pushback[_0x5d2ed6(0x172)] + 0.5;
                pushback['startBack'](_0x2f7624), _0x2be90c['innerHTML'] = _0x2f7624, _0x2c809c[_0x5d2ed6(0x156)] = _0x2f7624 * 0x2 + 0x28;
            } else {
                if (_0x25810f[_0x5d2ed6(0x12e)] === 0x28 && pushback[_0x5d2ed6(0x172)] > -0x14) {
                    let _0x568d06 = pushback[_0x5d2ed6(0x172)] - 0.5;
                    pushback[_0x5d2ed6(0x170)](_0x568d06), _0x2be90c[_0x5d2ed6(0x131)] = _0x568d06, _0x2c809c[_0x5d2ed6(0x156)] = _0x568d06 * 0x2 + 0x28;
                } else {
                    if (_0x25810f['keyCode'] === 0x27 && pushback[_0x5d2ed6(0x15d)] < 0x1) {
                        let _0x553f43 = Math[_0x5d2ed6(0x17a)]((pushback[_0x5d2ed6(0x15d)] + 0.02) * 0x64) / 0x64;
                        pushback[_0x5d2ed6(0x16f)](_0x553f43), _0x3eab34[_0x5d2ed6(0x131)] = _0x553f43, _0x2be97a[_0x5d2ed6(0x156)] = _0x553f43 * 0x32 + 0x32;
                    } else {
                        if (_0x25810f[_0x5d2ed6(0x12e)] === 0x25 && pushback[_0x5d2ed6(0x15d)] > -0x1) {
                            let _0x43d785 = Math[_0x5d2ed6(0x17a)]((pushback[_0x5d2ed6(0x15d)] - 0.02) * 0x64) / 0x64;
                            pushback[_0x5d2ed6(0x16f)](_0x43d785), _0x3eab34[_0x5d2ed6(0x131)] = _0x43d785, _0x2be97a[_0x5d2ed6(0x156)] = _0x43d785 * 0x32 + 0x32;
                        }
                    }
                }
            }
        });
    }
    pushback[_0x76c3fa(0x14c)] = ![], pushback['checkAircraft'] = function(_0x2ab80f) {
        return pushbackInfo[_0x2ab80f] ? !![] : ![];
    }, pushback[_0x76c3fa(0x128)] = function() {
        const _0x482a25 = _0x76c3fa;
        for (let _0x91881f = 0x0; _0x91881f < geofs[_0x482a25(0x163)]['instance'][_0x482a25(0x162)][_0x482a25(0x12f)][_0x482a25(0x14a)]; _0x91881f++) {
            if (geofs[_0x482a25(0x163)][_0x482a25(0x167)][_0x482a25(0x162)][_0x482a25(0x12f)][_0x91881f][_0x482a25(0x132)])
                for (let _0x4f6ba4 = 0x0; _0x4f6ba4 < geofs[_0x482a25(0x163)][_0x482a25(0x167)][_0x482a25(0x162)][_0x482a25(0x12f)][_0x91881f]['animations'][_0x482a25(0x14a)]; _0x4f6ba4++) {
                    geofs[_0x482a25(0x163)][_0x482a25(0x167)][_0x482a25(0x162)][_0x482a25(0x12f)][_0x91881f][_0x482a25(0x132)][_0x4f6ba4]['value'] == _0x482a25(0x15d) && (geofs[_0x482a25(0x163)]['instance']['setup']['parts'][_0x91881f][_0x482a25(0x132)][_0x4f6ba4][_0x482a25(0x156)] = 'yawPushback', geofs[_0x482a25(0x163)][_0x482a25(0x167)][_0x482a25(0x162)][_0x482a25(0x12f)][_0x91881f][_0x482a25(0x14f)] && (pushback[_0x482a25(0x14e)] = geofs[_0x482a25(0x163)][_0x482a25(0x167)][_0x482a25(0x162)]['parts'][_0x91881f]['animations'][_0x4f6ba4]['ratio']));
                }
        }
    }, pushback[_0x76c3fa(0x175)] = function() {
        const _0xc0bea3 = _0x76c3fa;
        clearInterval(pushback[_0xc0bea3(0x12d)]), geofs['aircraft'][_0xc0bea3(0x167)]['setup']['contactProperties'][_0xc0bea3(0x171)][_0xc0bea3(0x178)] = defaultFriction;
        for (let _0x1f9728 = 0x0; _0x1f9728 < geofs[_0xc0bea3(0x163)][_0xc0bea3(0x167)]['setup']['parts']['length']; _0x1f9728++) {
            if (geofs['aircraft']['instance']['setup']['parts'][_0x1f9728]['animations'])
                for (let _0x104b0f = 0x0; _0x104b0f < geofs[_0xc0bea3(0x163)][_0xc0bea3(0x167)][_0xc0bea3(0x162)][_0xc0bea3(0x12f)][_0x1f9728]['animations'][_0xc0bea3(0x14a)]; _0x104b0f++) {
                    geofs['aircraft'][_0xc0bea3(0x167)][_0xc0bea3(0x162)][_0xc0bea3(0x12f)][_0x1f9728][_0xc0bea3(0x132)][_0x104b0f][_0xc0bea3(0x156)] == _0xc0bea3(0x141) && (geofs['aircraft']['instance'][_0xc0bea3(0x162)][_0xc0bea3(0x12f)][_0x1f9728][_0xc0bea3(0x132)][_0x104b0f][_0xc0bea3(0x156)] = _0xc0bea3(0x15d));
                }
        }
    }, pushback[_0x76c3fa(0x13d)] = function() {
        pushback['addPushBackTruck']();
    }, pushback[_0x76c3fa(0x15e)] = function() {
        const _0x41d712 = _0x76c3fa;
        if (pushbackInfo[geofs['aircraft'][_0x41d712(0x167)]['id']]) {
            let _0x1c84f4 = {
                'name': _0x41d712(0x14b),
                'model': pushbackModels[pushbackInfo[geofs['aircraft'][_0x41d712(0x167)]['id']][_0x41d712(0x153)]],
                'position': pushbackInfo[geofs[_0x41d712(0x163)][_0x41d712(0x167)]['id']][_0x41d712(0x13f)],
                'animations': [{
                    'type': _0x41d712(0x15f),
                    'axis': 'Z',
                    'value': _0x41d712(0x141),
                    'ratio': pushback['defaultYaw']
                }, {
                    'value': _0x41d712(0x135),
                    'type': _0x41d712(0x157),
                    'value': _0x41d712(0x15c)
                }, {
                    'type': _0x41d712(0x15f),
                    'value': 'atilt',
                    'axis': 'X',
                    'ratio': -0x1
                }],
                'rotation': [0x0, 0x0, 0x0]
            };
            geofs[_0x41d712(0x163)][_0x41d712(0x167)][_0x41d712(0x143)]([_0x1c84f4], _0x41d712(0x150), 0x1, _0x41d712(0x16e));
        }
    };
    let _0x184d9f = document['getElementsByClassName']('geofs-autopilot-bar'),
        _0x5ca6a9 = document[_0x76c3fa(0x147)](_0x76c3fa(0x140));
    _0x5ca6a9[_0x76c3fa(0x155)]['add'](_0x76c3fa(0x164)), _0x5ca6a9['id'] = _0x76c3fa(0x12c), _0x5ca6a9['style'][_0x76c3fa(0x13e)] = _0x76c3fa(0x165), _0x5ca6a9[_0x76c3fa(0x131)] = _0x76c3fa(0x13a), _0x184d9f[0x0][_0x76c3fa(0x15b)](_0x5ca6a9);
    let _0x15fc99 = document[_0x76c3fa(0x16a)](_0x76c3fa(0x12c));
    _0x15fc99[_0x76c3fa(0x125)] = function() {
        _0x37eb5f();
    };
}

function _0x1c81() {
    const _0x53a943 = ['then', 'lockSpeed', '1258782BnpTvr', 'round', '6TtZgaV', '12AvIPhZ', 'onclick', 'speedInfo', '319TOOmos', 'setUpdate', '<style>\x0a.slidecontainer\x20{\x0a\x20\x20width:\x20100%;\x0a\x20\x20/*\x20Width\x20of\x20the\x20outside\x20container\x20*/\x0a}\x0a\x0a/*\x20The\x20slider\x20itself\x20*/\x0a.slider\x20{\x0a\x20\x20-webkit-appearance:\x20none;\x0a\x20\x20/*\x20Override\x20default\x20CSS\x20styles\x20*/\x0a\x20\x20appearance:\x20none;\x0a\x20\x20width:\x2050%;\x0a\x20\x20/*\x20Full-width\x20*/\x0a\x20\x20height:\x2025px;\x0a\x20\x20/*\x20Specified\x20height\x20*/\x0a\x20\x20background:\x20#d3d3d3;\x0a\x20\x20/*\x20Grey\x20background\x20*/\x0a\x20\x20outline:\x20none;\x0a\x20\x20/*\x20Remove\x20outline\x20*/\x0a\x20\x20opacity:\x200.7;\x0a\x20\x20/*\x20Set\x20transparency\x20(for\x20mouse-over\x20effects\x20on\x20hover)\x20*/\x0a\x20\x20-webkit-transition:\x20.2s;\x0a\x20\x20/*\x200.2\x20seconds\x20transition\x20on\x20hover\x20*/\x0a\x20\x20transition:\x20opacity\x20.2s;\x0a}\x0a\x0a/*\x20Mouse-over\x20effects\x20*/\x0a.slider:hover\x20{\x0a\x20\x20opacity:\x201;\x0a\x20\x20/*\x20Fully\x20shown\x20on\x20mouse-over\x20*/\x0a}\x0a\x0a/*\x20The\x20slider\x20handle\x20(use\x20-webkit-\x20(Chrome,\x20Opera,\x20Safari,\x20Edge)\x20and\x20-moz-\x20(Firefox)\x20to\x20override\x20default\x20look)\x20*/\x0a.slider::-webkit-slider-thumb\x20{\x0a\x20\x20-webkit-appearance:\x20none;\x0a\x20\x20/*\x20Override\x20default\x20look\x20*/\x0a\x20\x20appearance:\x20none;\x0a\x20\x20width:\x2025px;\x0a\x20\x20/*\x20Set\x20a\x20specific\x20slider\x20handle\x20width\x20*/\x0a\x20\x20height:\x2025px;\x0a\x20\x20/*\x20Slider\x20handle\x20height\x20*/\x0a\x20\x20background:\x20#04AA6D;\x0a\x20\x20/*\x20Green\x20background\x20*/\x0a\x20\x20cursor:\x20pointer;\x0a\x20\x20/*\x20Cursor\x20on\x20hover\x20*/\x0a}\x0a\x0a.slider::-moz-range-thumb\x20{\x0a\x20\x20width:\x2025px;\x0a\x20\x20/*\x20Set\x20a\x20specific\x20slider\x20handle\x20width\x20*/\x0a\x20\x20height:\x2025px;\x0a\x20\x20/*\x20Slider\x20handle\x20height\x20*/\x0a\x20\x20background:\x20#04AA6D;\x0a\x20\x20/*\x20Green\x20background\x20*/\x0a\x20\x20cursor:\x20pointer;\x0a\x20\x20/*\x20Cursor\x20on\x20hover\x20*/\x0a}\x0a\x0a.center\x20{\x0a\x20\x20font-family:\x20verdana;\x0a\x20\x20display:\x20center;\x0a}\x0a</style>\x0a<input\x20type=\x22checkbox\x22\x20id=\x22pushback\x22\x20name=\x22pushback\x22\x20value=\x22pushback\x22\x20class=\x22center\x22></input>\x0a<labelfor=\x22pushback\x22\x20class=\x22center\x22>\x20Enable\x20pushback\x20</label></p>\x20Yaw:\x0a<div\x20id=\x22yawInfo\x22>0</div>\x0a<div\x20class=\x22slidecontainer\x22>\x0a\x20\x20<input\x20type=\x22range\x22\x20min=\x220\x22\x20max=\x22100\x22\x20value=\x2250\x22\x20class=\x22slider\x22\x20id=\x22yaw\x22>\x0a\x20\x20</p>\x20Speed:\x20<div\x20id=\x22speedInfo\x22>0</div>\x0a\x20\x20<div\x20class=\x22slidecontainer\x22>\x0a\x20\x20\x20\x20<input\x20type=\x22range\x22\x20min=\x220\x22\x20max=\x2280\x22\x20value=\x2240\x22\x20class=\x22slider\x22\x20id=\x22speed\x22>\x0a\x20\x20\x20\x20</p>\x0a\x20\x20\x20\x20<button\x20class=\x22center\x22\x20type=\x22button\x22\x20id=\x22reset\x22>Reset</button>\x0a\x20\x20\x20\x20<br>\x0a\x20\x20</div>', 'animation', '363367mttbUH', 'pushbackButtonMain', 'lockInt', 'keyCode', 'parts', 'checkAircraft', 'innerHTML', 'animations', ',left=', 'pushBack', 'view', 'contactProperties', 'heading360', 'https://raw.githubusercontent.com/TotallyRealElonMusk/GeoFS-Pushback/main/pushback%20data/pushbackModel.json', 'destroy', '<div\x20style=\x22line-height:\x2027px;font-size:\x2012px\x20!important;pointer-events:\x20none;color:\x20#FFF;text-align:\x20center;\x22>PUSHBACK</div>', '4303656PWCiJH', 'json', 'addPushBackTruckHandler', 'cssText', 'pos', 'div', 'yawPushback', 'width', 'addParts', 'sin', 'stopBack', 'body', 'createElement', '1931860IqPriw', 'addEventListener', 'length', 'pushbackTruck', 'pushBackState', 'oninput', 'defaultYaw', 'collisionPoints', 'https://raw.githubusercontent.com/', 'cos', 'close', 'model', 'pushback', 'classList', 'value', 'show', 'object3d', 'document', '75250HvkrXo', 'append', 'pushBackTruck', 'yaw', 'addPushBackTruck', 'rotate', 'open', 'groundContact', 'setup', 'aircraft', 'control-pad', 'width:\x2090px;height:\x2025px;margin:\x200px\x2010px;border-radius:\x2015px;outline:\x20none;', 'height', 'instance', 'values', 'yawInfo', 'getElementById', 'rigidBody', '324036SVkzvQ', '4544724bXaXlh', 'Zup', 'startYaw', 'startBack', 'wheel', 'speed', 'onbeforeunload', '160yAxlOT', 'revertUpdate', 'Title'];
    _0x1c81 = function() {
        return _0x53a943;
    };
    return _0x1c81();
}
// ==UserScript==
// @name         GeoFS Extra Vehicles
// @version      1.6
// @description  Adds extra vehicles to GeoFS
// @author       AF267
// @updateURL    https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/main.js
// @downloadURL  https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/main.js
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// ==/UserScript==


(function () {
    'use strict';
    console.log("Extras script running...");

    // reload from error
    const savedState = localStorage.getItem("geofs_extras_last_state");
    const url = window.location.href;
    const jsonUrl = localStorage.getItem("json_url");

    if ((!url.startsWith("https://www.geo-fs.com/fly?a=")
         && !url.startsWith("https://www.geo-fs.com/geofs.php?a=")
         && !url.startsWith("https://beta.geo-fs.com/geofs.php?a=")
         && !url.startsWith("https://beta.geo-fs.com/fly?a=")
        ) && savedState) {

        const data = JSON.parse(savedState);
        if(data.aircraftUrl == jsonUrl){
            setTimeout(() => {
                loadAircraftFromUrl(data.aircraftUrl, data.aircraftId, data.aircraftName);
                setTimeout(() => {
                    geofs.flyTo([data.lat, data.lon, data.alt, data.heading, true]);
                }, 1000);
            }, 2000);
        }

    }

    // ALWAYS CHANGE BACK TO THIS:
    // https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/vehicles.json
    const DATA_URL = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/vehicles.json";

    const aircraftButton = document.querySelector('button[data-toggle-panel=".geofs-aircraft-list"]');
    if (!aircraftButton) {
        console.warn("Aircraft button not found.");
        return;
    }

    const extrasButton = aircraftButton.cloneNode(true);
    extrasButton.textContent = "Extras";
    extrasButton.removeAttribute("data-toggle-panel");
    extrasButton.setAttribute("data-toggle-panel", ".geofs-extras-list");
    extrasButton.id = "extras-button";
    aircraftButton.parentNode.insertBefore(extrasButton, aircraftButton);

    const extrasPanel = document.createElement("ul");
    extrasPanel.className = "geofs-list geofs-extras-list geofs-toggle-panel";

    // create div, temporary header only
    extrasPanel.innerHTML = `
        <div style="display: flex; align-items: center; gap: 10px; padding-left: 20px;">
            <img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/JXT%20Logo.png" style="width: 100px; height: auto;" />
            <h4 style="margin: 0;">GeoFS Extra Vehicles</h4>
        </div>
    `;

    const aircraftPanel = document.querySelector(".geofs-aircraft-list");
    if (aircraftPanel && aircraftPanel.parentNode) {
        aircraftPanel.parentNode.insertBefore(extrasPanel, aircraftPanel.nextSibling);
    }

    function createCategorySection(title, items) {
        const category = document.createElement("li");
        category.className = "geofs-list-collapsible-item";
        category.textContent = title;

        const sublist = document.createElement("ul");
        sublist.className = "geofs-collapsible";

        items.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })); // alphabetical sorting

        items.forEach(item => {
            const li = document.createElement("li");
            li.setAttribute("data-url", item.url);
            li.setAttribute("data-mpid", item.id);
            if (item.mp === "addon" && item.mpid) { li.setAttribute("data-broadcast-id", item.mpid); }

            const itemContent = document.createElement("span");
            const nameText = document.createTextNode(item.name);
            itemContent.appendChild(nameText);
            if (item.mp) {
                const mpIcon = document.createElement("img");
                mpIcon.style.width = "20px";
                mpIcon.style.height = "20px";
                mpIcon.style.marginLeft = "8px";

                if (item.mp === "green") {
                    mpIcon.src = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/green.png";
                } else if (item.mp === "yellow") {
                    mpIcon.src = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/yellow.png";
                } else if (item.mp === "red") {
                    mpIcon.src = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/red.png";
                }
                // this part is new, comment out if needed
                else if (item.mp === "addon") {
                    mpIcon.src = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/addon.png";
                    geofs.aircraftList[item.mpid] = {
                        id: item.mpid,
                        community: 1,
                        multiplayerFiles: "",
                        name: item.name,
                        path: item.url
                    };
                }
                // end new part

                itemContent.appendChild(mpIcon);
            }
            if (item.ls) {
                const lsIcon = document.createElement("img");
                lsIcon.style.width = "20px";
                lsIcon.style.height = "20px";
                lsIcon.style.marginLeft = "8px";

                if (item.ls === 1) {
                    lsIcon.src = "https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/ls-logo.png";
                }

                itemContent.appendChild(lsIcon);
            }

            if (item.author) {
                const authorLine = document.createElement("small");
                authorLine.style.display = "block";
                authorLine.style.lineHeight = "10px";
                authorLine.style.marginBottom = "15px";
                authorLine.style.color = "gray";
                authorLine.textContent = item.author;
                itemContent.appendChild(authorLine);
            }

            li.appendChild(itemContent);

            sublist.appendChild(li);
        });

        category.appendChild(sublist);
        return category;
    }

    // add about section to the end
    function appendAboutSection() {
        const aboutSection = document.createElement("li");
        aboutSection.className = "geofs-list-collapsible-item";
        aboutSection.textContent = "About";

        const aboutContent = document.createElement("ul");
        aboutContent.className = "geofs-collapsible";
        aboutContent.innerHTML = `
            <a href="https://github.com/af267/GeoFS-Extra-Vehicles" target="_blank" rel="nofollow"><h4>Current Version: 1.6</h4></a>
            <p>GeoFS Extra Vehicles is a privately maintained addon not associated with GeoFS.</p>
            <p>GeoFS Extra Vehicles is an addon developed by AF267 that adds external vehicles from JAaMDG's JXT Group as well as unreleased projects into the simulator.</p>
            <h5>Multiplayer Models</h5>
            <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/green.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model supported</span>
            <br/>
            <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/addon.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model only supported via addon</span>
            <br/>
            <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/yellow.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model shows, but of another similar vehicle</span>
            <br/>
            <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/red.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model not supported</span>
            <br/>
            <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/ls-logo.png" style="width: 24px; height: auto; margin: 8px">Compatible with <a src="https://github.com/kolos26/GEOFS-LiverySelector" target="_blank">LiverySelector</a> (not guaranteed liveries present)</span>
            <p>If you have any questions or if you have an aircraft (must have a working aircraft.json) you would like to add, visit the JAaMDG Discord</p>
            <a href="https://discord.gg/fcFQH6Qhb7" target="_blank" rel="nofollow"><img src="https://www.geo-fs.com/images/discord.png" style="margin: 10px 10px 10px 0px;"/></a>
            <p>Copyright © AF267 - 2026</p>
        `;
        aboutSection.appendChild(aboutContent);
        extrasPanel.appendChild(aboutSection);
    }

    // start new load
    function installSendUpdatePatch() {
        if (typeof multiplayer === "undefined" || !multiplayer.sendUpdate) {
            return false;
        }
        if (multiplayer.sendUpdate.__geofsExtrasPatched) {
            return true;
        }

        const originalSendUpdate = multiplayer.sendUpdate;
        const patchedSendUpdate = function () {
            const instance = geofs.aircraft && geofs.aircraft.instance;
            const record = instance && instance.aircraftRecord;
            const broadcastId = instance && instance.geofsExtrasBroadcastId;
            const ownerId = instance && instance.geofsExtrasBroadcastOwnerId;
            const realId = record ? record.id : null;

            const shouldSwap = broadcastId && record && ownerId != null && String(record.id) === String(ownerId);

            if (shouldSwap) {
                record.id = broadcastId;
            }
            try {
                return originalSendUpdate.apply(this, arguments);
            } finally {
                if (shouldSwap) {
                    record.id = realId;
                }
            }
        };
        patchedSendUpdate.__geofsExtrasPatched = true;
        multiplayer.sendUpdate = patchedSendUpdate;
        return true;
    }
    const patchInterval = setInterval(() => {
        if (installSendUpdatePatch()) {
            clearInterval(patchInterval);
        }
    }, 500);

    function loadAircraftFromUrl(baseUrl, mpID, name, broadcastId) {
        $.ajax(baseUrl + "aircraft.json", {
            dataType: "text",
            success: function (jsonText) {
                var customRecord = {
                    id: mpID,
                    name: name,
                    fullPath: baseUrl,
                    isPremium: false,
                    isCommunity: false,
                    definition: btoa(jsonText),
                    multiplayerFiles: [
                        baseUrl + "multiplayer.glb",
                        baseUrl + "multiplayer-low.glb"
                    ]
                };

                var parsedDefinition = geofs.aircraft.instance.parseRecord(JSON.stringify(customRecord));

                if (parsedDefinition) {
                    geofs.aircraft.instance.unloadAircraft();
                    geofs.aircraft.instance.fullPath = customRecord.fullPath;
                    geofs.aircraft.instance.aircraftRecord = customRecord;
                    geofs.aircraft.instance.init(parsedDefinition, geofs.aircraft.instance.getCurrentCoordinates());

                    geofs.aircraft.instance.geofsExtrasBroadcastId = broadcastId || null;
                    geofs.aircraft.instance.geofsExtrasBroadcastOwnerId = broadcastId ? mpID : null;
                } else {
                    ui.notification.show("Failed to parse aircraft.json");
                }
            },
            error: function () {
                ui.notification.show("Could not load aircraft.json");
            }
        });
    }
    // end new load

    extrasPanel.addEventListener("click", function (e) {
        const li = e.target.closest("li[data-url]");
        if (li) {
            const url = li.getAttribute("data-url");
            const mpID = li.getAttribute("data-mpid");
            const broadcastId = li.getAttribute("data-broadcast-id");
            const name = li.textContent || li.innerText;
            localStorage.setItem("json_url", url);
            loadAircraftFromUrl(url, mpID, name, broadcastId);
        }
    });

    // save aircraft and location
    window.addEventListener("beforeunload", function () {
        if (geofs && geofs.aircraft && geofs.aircraft.instance) {
            // gear down?
            const groundAlt = geofs.api.getGroundAltitude(geofs.aircraft.instance.llaLocation);
            const correctedAlt = geofs.aircraft.instance.llaLocation[2] - geofs.aircraft.instance.definition.startAltitude;
            let altToSave = geofs.aircraft.instance.llaLocation[2];
            if (Math.abs(correctedAlt - groundAlt) <= 5) {
                altToSave = 0;
            }
            const saveData = {
                lat: geofs.aircraft.instance.llaLocation[0],
                lon: geofs.aircraft.instance.llaLocation[1],
                alt: altToSave,
                heading: geofs.aircraft.instance.htr[0],

                aircraftUrl: geofs.aircraft.instance.fullPath,
                aircraftId: geofs.aircraft.instance.id,
                aircraftName: geofs.aircraft.instance.aircraftRecord.name
            };
            localStorage.setItem("geofs_extras_last_state", JSON.stringify(saveData));
        }
    });

    fetch(DATA_URL)
        .then(response => response.json())
        .then(data => {
            for (const [category, items] of Object.entries(data)) {
                const section = createCategorySection(category, items);
                extrasPanel.appendChild(section);
            }
            appendAboutSection();
        })
        .catch(error => {
            console.error("Error loading vehicle data:", error);

            // emergency purposes backup
            extrasPanel.innerHTML += `
                <div style="display: flex; align-items: center; gap: 10px; padding-left: 20px;">
                    <img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/JXT%20Logo.png" style="width: 100px; height: auto;" />
                    <h4 style="margin: 0;">GeoFS Extra Vehicles</h4>
                    <p>Error: Too many requests to GitHub. Could not load latest JSON data. Incomplete list of vehicles.
                </div>
                <li class="geofs-list-collapsible-item">
                    Aircraft
                    <ul class="geofs-collapsible">
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/md11_380019_5369/" data-mpid="1023">McDonnell Douglas MD-11 (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/c25a_380019_5367/" data-mpid="1021">Cessna Citation CJ2 (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/heli_380019_5371/" data-mpid="1025">Eurocopter AS365 Dauphin (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/e190_380019_5372/" data-mpid="1018">Embraer E190 (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/crj900_380019_5389/" data-mpid="1016">Bombardier CRJ900 (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/A160_267286_3007/" data-mpid="50">Paramotor (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/P180Y_267286_3557/" data-mpid="2000">Starship SN5 (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/NK-V_267286_2525/" data-mpid="1014">Ilyushin Il-76TD (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Piper%20XCub_380019_3226/" data-mpid="1">Piper PA-18 Super Cub (GeoFS)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Cessna%20Skymaster%20(Nightheart/Kitten-cat)_380019_4792/" data-mpID="2">Cessna 337 Super Skymaster (by Nightheart)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Hang%20Glider%20Belgium_380019_3111/" data-mpid="50">Hang Glider Belgium (by Johani)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Sikorsky UH-60 Black Hawk_380019_3068/" data-mpid="2806">Sikorsky UH-60 Black Hawk (by Spice_9)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/c650_380019_5390/" data-mpid="2706">Bombardier Challenger 650 (by Ryan Xu)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/72e_380019_5519/" data-mpid="1005">Boeing 777-200ER (by MirageModels)</li>
                    </ul>
                </li>
                <li class="geofs-list-collapsible-item">
                    Ground Vehicles
                    <ul class="geofs-collapsible">
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/truck_380019_5368/" data-mpid="1027">Food Service Truck (ADSB)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/NeoAD XTerra_267286_4894/" data-mpid="1027">XTerra SUV (2024 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Steelbird Sagittarius Pulsar_267286_5155/" data-mpid="102">Sagittarius Hypercar (2025 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/miata2_380019_5509/" data-mpid="102">Mazda MX-5 Miata (by MirageModels)</li>
                    </ul>
                </li>
                <li class="geofs-list-collapsible-item">
                    Miscellaneous
                    <ul class="geofs-collapsible">
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/CMV Probability_267286_5009/" data-mpid="2000">CMV Probability Megayacht (2025 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/X2000BWB_267286_2329/" data-mpid="2000">Northtech RADIO (2025 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Northtech UTOPIA_267286_4136/" data-mpid="2000">Northtech UTOPIA (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/ARCHANGEL_267286_3974/" data-mpid="2000">Northtech ARCHANGEL (2023 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Proximus Hovercraft_267286_4644/" data-mpid="2000">Proximus Hovercraft (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/WK2 testbed_267286_2783/" data-mpid="5193">Boeing 747x (2025 APRIL FOOLS) (by AF267)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/type055_380019_5388/" data-mpid="2000">Type 055 Destroyer (by MirageModels)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/Jetpack_380019_5385/" data-mpid="103">Jetpack Wingsuit (by GeoFS & Nightheart)</li>
                    </ul>
                </li>
                <li class="geofs-list-collapsible-item">
                    Archived
                    <ul class="geofs-collapsible">
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/alphajet_380019_5403/" data-mpid="3">Dassault-Dornier Alpha Jet (by GeoFS)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/dc3_380019_5401/" data-mpid="16">Douglas DC-3 (by GeoFS)</li>
                        <li data-url="https://www.geo-fs.com/backend/aircraft/repository/a380_380019_5402/" data-mpid="1012">Airbus A380 (by GeoFS)</li>
                    </ul>
                </li>
                <li class="geofs-list-collapsible-item">
                    About
                    <ul class="geofs-collapsible">
                        <a href="https://github.com/af267/GeoFS-Extra-Vehicles" target="_blank" rel="nofollow"><h4>Current Version: 1.6</h4></a>
                        <p>GeoFS Extra Vehicles is a privately maintained addon not associated with GeoFS.</p>
                        <p>GeoFS Extra Vehicles is an addon developed by AF267 that adds external vehicles from JAaMDG's JXT Group as well as unreleased projects into the simulator.</p>
                        <h5>Multiplayer Models</h5>
                        <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/green.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model supported</span>
                        <br/>
                        <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/addon.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model only supported via addon</span>
                        <br/>
                        <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/yellow.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model shows, but of another similar vehicle</span>
                        <br/>
                        <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/red.png" style="width: 24px; height: auto; margin: 8px">Multiplayer model not supported</span>
                        <br/>
                        <span><img src="https://raw.githubusercontent.com/af267/GeoFS-Extra-Vehicles/refs/heads/main/ls-logo.png" style="width: 24px; height: auto; margin: 8px">Compatible with <a src="https://github.com/kolos26/GEOFS-LiverySelector" target="_blank">LiverySelector</a> (must be enabled, does not guarantee multiplayer liveries supported)</span>
                        <p>If you have any questions or if you have an aircraft (must have a working aircraft.json) you would like to add, visit the JAaMDG Discord</p>
                        <a href="https://discord.gg/fcFQH6Qhb7" target="_blank" rel="nofollow"><img src="https://www.geo-fs.com/images/discord.png" style="margin: 10px 10px 10px 0px;"/></a>
                        <p>Copyright © AF267 - 2026</p>
                    </ul>
                </li>
            `;
        });

})();
// ==UserScript==
// @name         GeoFS Apron Floodlights Dev
// @namespace    geofs-apron-floodlights-dev
// @version      1.0.2
// @description  Apron floodlight masts at the stands of real airports in GeoFS, lighting the ground at night. Placed automatically clear of taxiways and aircraft wingspans; dev mode lets you move, turn, add or remove masts (they follow the terrain). Settings: FLOODLIGHTS button in the bottom bar or Alt+J.
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://geo-fs.com/geofs.php*
// @match        https://beta.geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @run-at       document-idle
// @noframes
// @license      MIT
// ==/UserScript==

/*  GeoFS Apron Floodlights Dev
 *  - Stands from the GeoFS Charts data set (X-Plane ramp starts: position, heading, ICAO size A-F),
 *    otherwise from OpenStreetMap (aeroway=parking_position).
 *  - Masts stand at the head of the stands, clear of every stand envelope (wingspan + ICAO wingtip
 *    clearance), taxiways / taxilanes (ICAO distance to objects) and the runway strip.
 *  - At night the nearest masts light the ground (post-process spot lights through the depth buffer).
 *  - Dev mode: drag masts over the terrain, turn them, add or remove them. Changes are kept per airport.
 *  - "Copy settings" puts all settings and your mast changes on the clipboard, to share them.
 *  Data: OpenStreetMap contributors (ODbL), GeoFS Charts data set (machpoint82/geofs-aero-deck).
 */

(function () {
  'use strict';
  if (window.__geofsApronFloodlights) return;
  window.__geofsApronFloodlights = true;

  const VERSION = '1.0.2';
  const DEG = Math.PI / 180, EARTH_R = 6378137;
  const log = (...a) => console.log('[Floodlights]', ...a);

  // ---------------------------------------------------------------- small helpers
  function makeProj(lat0, lon0) {
    const cos0 = Math.cos(lat0 * DEG);
    return {
      fwd: (lat, lon) => [(lon - lon0) * DEG * EARTH_R * cos0, (lat - lat0) * DEG * EARTH_R],
      inv: (x, y) => [lat0 + y / (DEG * EARTH_R), lon0 + x / (DEG * EARTH_R * cos0)],
    };
  }
  function removePrimitive(p) {
    if (p && !p.isDestroyed()) try { geofs.api.viewer.scene.primitives.remove(p); } catch (e) { /* gone */ }
  }
  async function sampleHeights(points) {
    const viewer = geofs.api.viewer;
    const provider = viewer.terrainProvider || viewer.scene.globe.terrainProvider;
    if (!provider || (Cesium.EllipsoidTerrainProvider && provider instanceof Cesium.EllipsoidTerrainProvider)) return false;
    const cartos = points.map(p => Cesium.Cartographic.fromDegrees(p.lon, p.lat));
    const allOk = () => cartos.every(c => Number.isFinite(c.height));
    let ok = false;
    try { await Cesium.sampleTerrainMostDetailed(provider, cartos); ok = allOk(); } catch (e) { /* fall back */ }
    if (!ok) {
      for (const lvl of [15, 14, 13, 12]) {
        cartos.forEach(c => { c.height = undefined; });
        try { await Cesium.sampleTerrain(provider, lvl, cartos); if (allOk()) { ok = true; break; } } catch (e) { /* next */ }
      }
    }
    if (!ok) return false;
    points.forEach((p, i) => { p.h = cartos[i].height; });
    return true;
  }
  function toLatLon(v) {
    if (!v) return null;
    if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return [v[0], v[1]];
    if (typeof v === 'object') {
      if (typeof v.x === 'number' && typeof v.z === 'number' && Math.abs(v.x) > 1000) {
        const c = Cesium.Cartographic.fromCartesian(v);
        return c ? [c.latitude / DEG, c.longitude / DEG] : null;
      }
      const lat = v.lat ?? v.latitude, lon = v.lon ?? v.lng ?? v.longitude;
      if (typeof lat === 'number' && typeof lon === 'number') return [lat, lon];
    }
    return null;
  }
  function runwayGeo(r) {
    const t1 = toLatLon(r.threshold1) || toLatLon(r.threshold1Cartesian);
    const t2 = toLatLon(r.threshold2) || toLatLon(r.threshold2Cartesian);
    return t1 && t2 ? { t1, t2 } : null;
  }
  function aircraftLatLon() {
    try {
      const lla = geofs.aircraft.instance.llaLocation;
      if (lla && typeof lla[0] === 'number') return [lla[0], lla[1]];
    } catch (e) { /* camera */ }
    const c = geofs.api.viewer.scene.camera.positionCartographic;
    return [c.latitude / DEG, c.longitude / DEG];
  }

  // OpenStreetMap (Overpass): fastest mirror wins and is remembered
  const OSM_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const OSM_EP_KEY = 'kxfl.osmEndpoint';
  let osmEndpoint = null;
  try { osmEndpoint = localStorage.getItem(OSM_EP_KEY); } catch (e) { /* none */ }
  async function overpassGet(url, q, ms) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url + '?data=' + encodeURIComponent(q), { signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(to); }
  }
  async function overpassQuery(q) {
    if (osmEndpoint) { try { return await overpassGet(osmEndpoint, q, 60000); } catch (e) { /* race below */ } }
    try {
      const { url, js } = await Promise.any(OSM_ENDPOINTS.map(url => overpassGet(url, q, 60000).then(js => ({ url, js }))));
      osmEndpoint = url;
      try { localStorage.setItem(OSM_EP_KEY, url); } catch (e) { /* ignore */ }
      return js;
    } catch (e) { return null; }
  }
  let osmQueue = Promise.resolve();
  const CONFIG = { osm: { enabled: true, cacheDays: 14 } };

  // dusk / dawn: lamp heads fade like airport lights (ground light uses the sun in the shader)
  let fadeFactor = 1;
  function computeFade() {
    try {
      const time = geofs.api.viewer.clock.currentTime;
      const sunI = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
      const m = Cesium.Transforms.computeTemeToPseudoFixedMatrix(time);
      const sun = Cesium.Matrix3.multiplyByVector(m, sunI, new Cesium.Cartesian3());
      const obs = geofs.api.viewer.scene.camera.positionWC;
      const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(obs, new Cesium.Cartesian3());
      const dir = Cesium.Cartesian3.normalize(Cesium.Cartesian3.subtract(sun, obs, new Cesium.Cartesian3()), new Cesium.Cartesian3());
      const el = Math.asin(Cesium.Cartesian3.dot(up, dir)) / DEG;
      return Math.max(0, Math.min(1, (2 - el) / 7));
    } catch (e) { return 1; }
  }

  // ---------------------------------------------------------------- settings
  const FL_KEY = 'kxfl.settings.v1';
  const FL_DEF = {
    enabled: true, zones: false, spacing: 70, headDist: 18, extraClear: 0, height: 1,
    brightness: 0.1, lampSize: 0.8, fovComp: true,
    ground: true, gStrength: 0.4, gRange: 400, gAim: 52, gBeam: 121, gSoft: 0.73, gFalloff: 0, gWarm: 0.35,
    gFill: 0.45, gTexture: 0.13, gPaint: 0.9, gSoftLimit: 0, gMax: 20, gVert: 0.15,
  };
  const FL = Object.assign({}, FL_DEF, (() => { try { return JSON.parse(localStorage.getItem(FL_KEY) || '{}') || {}; } catch (e) { return {}; } })());
  const flSave = () => { try { localStorage.setItem(FL_KEY, JSON.stringify(FL)); } catch (e) { /* ignore */ } };
  const UI_KEY = 'kxfl.ui.v1';
  const UI = Object.assign({ x: null, y: null, open: {} }, (() => { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (e) { return {}; } })());
  const uiSave = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(UI)); } catch (e) { /* ignore */ } };

  const FL_CHARTS = 'https://cdn.jsdelivr.net/gh/machpoint82/geofs-aero-deck@main/charts/';
  // ICAO code letter: max wingspan, wingtip clearance on a stand, taxiway / stand-taxilane centreline to object (Annex 14)
  const FL_CODE = {
    A: { span: 15, clr: 3, tw: 16.25, tl: 12 },
    B: { span: 24, clr: 3, tw: 21.5, tl: 16.5 },
    C: { span: 36, clr: 4.5, tw: 26, tl: 22.5 },
    D: { span: 52, clr: 7.5, tw: 37, tl: 33.5 },
    E: { span: 65, clr: 7.5, tw: 43.5, tl: 42 },
    F: { span: 80, clr: 7.5, tw: 51, tl: 50.5 },
  };
  const FL_ORDER = 'ABCDEF';
  const flMaxCode = (a, b) => (FL_ORDER.indexOf(a) >= FL_ORDER.indexOf(b) ? a : b);
  const FL_STRIP = 150;        // m either side of the runway centreline
  const FL_NOSE = 8;           // m the aircraft sticks out in front of the stand point (nose gear)

  // ---------------------------------------------------------------- data
  function flCodeFromCats(cats) {
    const c = String(cats || '');
    if (/heavy/.test(c)) return 'E';
    if (/jets/.test(c)) return 'C';
    if (/turboprops/.test(c)) return 'C';
    return 'B';
  }
  function flFromCharts(js) {
    const stands = [];
    for (const g of js.gates || []) {
      if (!Number.isFinite(g.lat) || !Number.isFinite(g.lon) || !Number.isFinite(g.heading)) continue;
      if (g.type !== 'gate' && g.type !== 'tie_down') continue;      // 'misc' = run-up / de-icing pads, 'hangar'
      const cats = String(g.aircraft_categories || '');
      if (!cats || /^helos$/.test(cats)) continue;
      const code = /^[A-F]$/.test(g.operation_type || '') ? g.operation_type : flCodeFromCats(cats);   // apt.dat: ICAO width code
      stands.push({ lat: +g.lat.toFixed(7), lon: +g.lon.toFixed(7), hdg: ((g.heading % 360) + 360) % 360, code,
        name: g.name || '', kind: g.type, cargo: g.airline_category === 'cargo' });
    }
    const net = [];
    const t = js.taxi_network || {}, nodes = t.nodes || {};
    for (const e of t.edges || []) {
      const a = nodes[e.n1], b = nodes[e.n2];
      if (a && b) net.push([[+a.lat.toFixed(6), +a.lon.toFixed(6)], [+b.lat.toFixed(6), +b.lon.toFixed(6)]]);
    }
    return { stands, net };
  }
  // -> { stands: [...], net: [...] } (empty when Charts has no data for this airport) or null (not reachable)
  async function flCharts(icao) {
    const key = 'alf.flc.' + icao;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 14 * 864e5) return c.d; } catch (e) { /* none */ }
    let d;
    try {
      const res = await fetch(FL_CHARTS + encodeURIComponent(icao) + '.json');
      if (res.status === 404) d = { stands: [], net: [] };
      else if (!res.ok) return null;
      else d = flFromCharts(await res.json());
    } catch (e) { return null; }
    try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d })); } catch (e) { /* quota */ }
    return d;
  }
  // OSM: taxiways, taxilanes, runways, aprons, parking positions, buildings near the aprons
  const flOsmMem = new Map();
  function flOsm(bbox) {
    const key = bbox.map(v => v.toFixed(3)).join(',');
    if (flOsmMem.has(key)) return flOsmMem.get(key);
    const p = (async () => {
      const ls = 'alf.flo.' + key;
      try { const c = JSON.parse(localStorage.getItem(ls) || 'null'); if (c && Date.now() - c.t < CONFIG.osm.cacheDays * 864e5) return c.w; } catch (e) { /* none */ }
      const q = `[out:json][timeout:60];(way["aeroway"~"^(taxiway|taxilane|runway|apron|parking_position|terminal|hangar)$"](${key});node["aeroway"="parking_position"](${key}););out tags geom;`
        + `way["aeroway"="apron"](${key})->.ap;way["building"](around.ap:80);out tags geom;`;
      const run = async () => {
        const js = await overpassQuery(q);
        if (!js) return null;
        const out = [], seen = new Set();
        for (const e of js.elements || []) {
          const t = e.tags || {};
          if (seen.has(e.type + e.id)) continue;
          seen.add(e.type + e.id);
          let k = t.aeroway || '';
          if (k === 'terminal' || k === 'hangar' || (!k && t.building)) k = 'building';
          if (k === 'parking_position') k = 'stand';
          if (!/^(taxiway|taxilane|runway|apron|stand|building)$/.test(k)) continue;
          if (e.type === 'way' && e.geometry && e.geometry.length >= 2) out.push({ k, p: e.geometry.map(g => [+g.lat.toFixed(6), +g.lon.toFixed(6)]) });
          else if (e.type === 'node' && k === 'stand' && Number.isFinite(e.lat)) out.push({ k, p: [[+e.lat.toFixed(6), +e.lon.toFixed(6)]] });
        }
        return out;
      };
      const job = osmQueue.then(run, run);
      osmQueue = job.then(() => new Promise(r => setTimeout(r, 300)), () => {});
      const w = await job;
      if (w) { try { localStorage.setItem(ls, JSON.stringify({ t: Date.now(), w })); } catch (e) { /* quota: memory only */ } }
      else flOsmMem.delete(key);
      return w;
    })();
    flOsmMem.set(key, p);
    return p;
  }

  // ---------------------------------------------------------------- geometry (local metres)
  function flSegDist(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - t * dx, py - ay - t * dy);
  }
  function flInPoly(x, y, pts) {
    let ins = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
    }
    return ins;
  }
  // stand envelope: from the tail (back) to the nose (front), wingspan + clearance either side
  function flInEnv(s, x, y, m) {
    const dx = x - s.x, dy = y - s.y;
    const u = dx * s.fx + dy * s.fy, v = dx * s.fy - dy * s.fx;
    return u > -s.back - m && u < s.front + m && Math.abs(v) < s.half + m;
  }
  function flEnvCorners(s) {
    const c = [];
    for (const [u, v] of [[s.front, -s.half], [s.front, s.half], [-s.back, s.half], [-s.back, -s.half]]) c.push([s.x + s.fx * u + s.fy * v, s.y + s.fy * u - s.fx * v]);
    return c;
  }

  // OSM parking positions -> stands (heading from the lead-in line, size from the spacing to the neighbours)
  function flStandsFromOsm(ways, proj) {
    const lanes = [];
    for (const w of ways) if (w.k === 'taxiway' || w.k === 'taxilane') {
      const P = w.p.map(q => proj.fwd(q[0], q[1]));
      for (let i = 1; i < P.length; i++) lanes.push([P[i - 1][0], P[i - 1][1], P[i][0], P[i][1]]);
    }
    const near = (x, y) => {
      let best = Infinity, seg = null;
      for (const s of lanes) { const d = flSegDist(x, y, s[0], s[1], s[2], s[3]); if (d < best) { best = d; seg = s; } }
      return { d: best, seg };
    };
    const raw = [];
    for (const w of ways) {
      if (w.k !== 'stand') continue;
      const P = w.p.map(q => proj.fwd(q[0], q[1]));
      let x, y, hx, hy;
      if (P.length >= 2) {
        // the stop point is the end furthest from the taxi lanes
        const a = P[0], b = P[P.length - 1];
        const fwd = near(b[0], b[1]).d >= near(a[0], a[1]).d;
        const end = fwd ? b : a, prev = fwd ? P[P.length - 2] : P[1];
        x = end[0]; y = end[1]; hx = end[0] - prev[0]; hy = end[1] - prev[1];
      } else {
        [x, y] = P[0];
        const n = near(x, y);
        if (!n.seg) continue;
        const s = n.seg, dx = s[2] - s[0], dy = s[3] - s[1], L = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L));
        hx = x - (s[0] + t * dx); hy = y - (s[1] + t * dy);    // nose points away from the lane
      }
      const l = Math.hypot(hx, hy);
      if (!(l > 0.1)) continue;
      raw.push({ x, y, fx: hx / l, fy: hy / l });
    }
    const out = [];
    for (const s of raw) {
      let nn = Infinity;
      for (const o of raw) if (o !== s) nn = Math.min(nn, Math.hypot(o.x - s.x, o.y - s.y));
      const span = Number.isFinite(nn) && nn < 120 ? nn - 7.5 : 36;
      const code = span > 66 ? 'F' : span > 53 ? 'E' : span > 37 ? 'D' : span > 25 ? 'C' : span > 16 ? 'B' : 'A';
      const [lat, lon] = proj.inv(s.x, s.y);
      out.push({ lat, lon, hdg: ((Math.atan2(s.fx, s.fy) / DEG) + 360) % 360, code, name: '', kind: 'osm' });
    }
    return out;
  }

  // The placement itself. Returns stands (local), masts, rejected candidates, keep-out lines.
  function flPlan(stands, ways, net, proj, opt) {
    const S = stands.map(s => {
      const C = FL_CODE[s.code] || FL_CODE.C, a = s.hdg * DEG;
      const [x, y] = proj.fwd(s.lat, s.lon);
      return Object.assign({}, s, { x, y, fx: Math.sin(a), fy: Math.cos(a), C,
        half: C.span / 2 + C.clr + opt.extraClear, front: FL_NOSE, back: C.span + 2 });
    });
    const lines = [];
    let hasTaxi = false;
    for (const w of ways || []) {
      if (!/^(taxiway|taxilane|runway)$/.test(w.k)) continue;
      if (w.k !== 'runway') hasTaxi = true;
      lines.push({ kind: w.k, pts: w.p.map(q => proj.fwd(q[0], q[1])) });
    }
    if (!hasTaxi) for (const e of net || []) lines.push({ kind: 'taxilane', pts: e.map(q => proj.fwd(q[0], q[1])), net: true });
    const segs = [];
    for (const l of lines) {
      for (let i = 1; i < l.pts.length; i++) {
        const [ax, ay] = l.pts[i - 1], [bx, by] = l.pts[i];
        segs.push({ ax, ay, bx, by, kind: l.kind, x0: Math.min(ax, bx), x1: Math.max(ax, bx), y0: Math.min(ay, by), y1: Math.max(ay, by) });
      }
    }
    const builds = [];
    for (const w of ways || []) {
      if (w.k !== 'building' || w.p.length < 4) continue;
      const pts = w.p.map(q => proj.fwd(q[0], q[1]));
      builds.push({ pts, x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), y1: Math.max(...pts.map(p => p[1])) });
    }
    // largest aircraft code within 150 m: decides the taxiway / taxilane clearance there
    const codeAt = (x, y) => {
      let c = 'A';
      for (const s of S) if (Math.abs(s.x - x) < 150 && Math.abs(s.y - y) < 150 && Math.hypot(s.x - x, s.y - y) < 150) c = flMaxCode(c, s.code);
      return c === 'A' ? 'C' : c;
    };
    const inBuilding = (x, y) => builds.some(b => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && flInPoly(x, y, b.pts));
    const check = (x, y) => {
      for (const s of S) if (flInEnv(s, x, y, 1.5)) return 'stand';
      const C = FL_CODE[codeAt(x, y)];
      for (const g of segs) {
        const lim = g.kind === 'runway' ? FL_STRIP : (g.kind === 'taxiway' ? C.tw : C.tl) + opt.extraClear;
        if (x < g.x0 - lim || x > g.x1 + lim || y < g.y0 - lim || y > g.y1 + lim) continue;
        if (flSegDist(x, y, g.ax, g.ay, g.bx, g.by) < lim) return g.kind === 'runway' ? 'runway' : 'taxi';
      }
      return null;
    };

    // candidates: head of every stand, on its centre line and on both corners (= between two stands)
    let cands = [];
    for (const s of S) {
      for (const side of [-1, 0, 1]) {
        const v = side * s.half;
        const u = s.front + opt.headDist;
        cands.push({ x: s.x + s.fx * u + s.fy * v, y: s.y + s.fy * u - s.fx * v, src: [s], corner: side !== 0 });
      }
    }
    // corners of neighbouring stands meet: merge them into one "between two stands" spot
    const merged = [];
    for (const c of cands) {
      const s0 = c.src[0];
      const m = c.corner && merged.find(o => o.corner && Math.hypot(o.x - c.x, o.y - c.y) < 14 && o.src[0].fx * s0.fx + o.src[0].fy * s0.fy > 0.7);
      if (m) { const n = m.src.length; m.x = (m.x * n + c.x) / (n + 1); m.y = (m.y * n + c.y) / (n + 1); m.src.push(c.src[0]); }
      else merged.push(c);
    }
    cands = merged;
    for (const c of cands) {
      c.reason = check(c.x, c.y);
      if (c.reason || !inBuilding(c.x, c.y)) continue;
      // inside a terminal / hangar: move it out in front of the building (towards the stand) if there is room
      const s = c.src[0];
      let moved = false;
      for (let k = 2; k <= 40; k += 2) {
        const x = c.x - s.fx * k, y = c.y - s.fy * k;
        if (inBuilding(x, y)) continue;
        const x2 = x - s.fx * 2, y2 = y - s.fy * 2;
        if (!check(x2, y2)) { c.x = x2; c.y = y2; moved = true; }
        break;
      }
      if (!moved) c.roof = true;
    }
    const ok = cands.filter(c => !c.reason);
    ok.sort((a, b) => (b.src.length - a.src.length) || ((b.corner ? 1 : 0) - (a.corner ? 1 : 0)) || (a.roof ? 1 : 0) - (b.roof ? 1 : 0));
    const masts = [];
    for (const c of ok) {
      // spacing counts within one row of stands (a pier has its own masts on both sides)
      const f = c.src[0];
      if (masts.some(m => Math.hypot(m.x - c.x, m.y - c.y) < (m.src[0].fx * f.fx + m.src[0].fy * f.fy > 0.5 ? opt.spacing : 25))) { c.reason = 'spacing'; continue; }
      masts.push(c);
    }
    // aim each mast at the stands around it; height follows the biggest aircraft it lights
    for (const m of masts) {
      let ax = 0, ay = 0, code = 'A', n = 0;
      const s0 = m.src[0];
      for (const s of m.src) code = flMaxCode(code, s.code);
      for (const s of S) {
        if (s.fx * s0.fx + s.fy * s0.fy < 0.5) continue;          // only the row this mast belongs to
        const cx = s.x - s.fx * s.back * 0.4, cy = s.y - s.fy * s.back * 0.4;
        const d = Math.hypot(cx - m.x, cy - m.y);
        if (d > 120 || d < 1 || (cx - m.x) * -s0.fx + (cy - m.y) * -s0.fy <= 0) continue;
        const w = 1 / (1 + d / 40);
        ax += (cx - m.x) / d * w; ay += (cy - m.y) / d * w; n++;
        if (d < 70) code = flMaxCode(code, s.code);
      }
      if (!n) { const s = m.src[0]; ax = -s.fx; ay = -s.fy; code = s.code; }
      const l = Math.hypot(ax, ay) || 1;
      m.ax = ax / l; m.ay = ay / l; m.code = code; m.n = n;
      m.h = ({ A: 16, B: 18, C: 22, D: 26, E: 30, F: 32 }[code] || 24) * opt.height;
      m.lamps = code >= 'D' ? 4 : 3;
    }
    return { S, masts, rejected: cands.filter(c => c.reason), lines };
  }

  // ---------------------------------------------------------------- mast edits (dev mode), per airport
  const ED_KEY = 'kxfl.edits.v1';
  let EDITS = (() => { try { return JSON.parse(localStorage.getItem(ED_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  const edSave = () => { try { localStorage.setItem(ED_KEY, JSON.stringify(EDITS)); } catch (e) { /* ignore */ } };
  function editsFor(icao, create) {
    let E = EDITS[icao];
    if (!E && create) E = EDITS[icao] = { moved: {}, removed: [], added: [] };
    return E || { moved: {}, removed: [], added: [] };
  }
  const r6 = v => +(+v).toFixed(6);
  function setAim(m, deg) {
    m.aim = ((deg % 360) + 360) % 360;
    m.ax = Math.sin(m.aim * DEG); m.ay = Math.cos(m.aim * DEG);
  }
  // auto masts get a stable key from their computed position; then the saved changes are applied
  function applyEdits(plan, proj, icao) {
    const E = editsFor(icao);
    const out = [];
    let uid = 0;
    for (const m of plan.masts) {
      const [lat, lon] = proj.inv(m.x, m.y);
      m.key = lat.toFixed(5) + ',' + lon.toFixed(5);
      m.aim = ((Math.atan2(m.ax, m.ay) / DEG) + 360) % 360;
      if (E.removed.includes(m.key)) continue;
      const mv = E.moved[m.key];
      if (mv) { [m.x, m.y] = proj.fwd(mv.lat, mv.lon); setAim(m, mv.aim); m.roof = false; m.edited = true; }
      m.uid = ++uid;
      out.push(m);
    }
    for (const a of E.added) {
      const [x, y] = proj.fwd(a.lat, a.lon);
      const m = { x, y, src: [], code: a.code || 'D', h: (a.h || 26) * FL.height, lamps: a.lamps || 3, key: a.key, added: true, edited: true, uid: ++uid };
      setAim(m, a.aim);
      out.push(m);
    }
    plan.masts = out;
  }
  function recordEdit(m) {
    const E = editsFor(fl.icao, true);
    if (m.added) {
      const a = E.added.find(x => x.key === m.key);
      if (a) Object.assign(a, { lat: r6(m.lat), lon: r6(m.lon), aim: Math.round(m.aim * 10) / 10 });
    } else {
      E.moved[m.key] = { lat: r6(m.lat), lon: r6(m.lon), aim: Math.round(m.aim * 10) / 10 };
    }
    m.edited = true;
    edSave();
  }

  // ---------------------------------------------------------------- rendering: every mast (pole + lamp bar) is one model
  const fl = { icao: null, busy: false, status: 'idle', msg: '', data: null, plan: null, prims: [], mastPrims: new Set(),
    lampColl: null, lastTry: 0, renderId: 0, beamsReady: false, gMsg: '' };

  function flClearPrims() {
    fl.renderId++;
    for (const p of fl.prims) removePrimitive(p);
    for (const p of fl.mastPrims) removePrimitive(p);
    fl.prims = []; fl.mastPrims.clear(); fl.lampColl = null; fl.beamsReady = false;
    dev.sel = null;
  }
  function flClear() { flClearPrims(); fl.icao = null; fl.plan = null; fl.data = null; fl.status = 'idle'; fl.msg = ''; }
  function flLampAlpha() { return Math.min(1, Math.max(0, fadeFactor) * FL.brightness); }

  let GEO = null;
  function geoms() {
    if (GEO) return GEO;
    const VF = Cesium.PerInstanceColorAppearance.VERTEX_FORMAT;
    GEO = {
      poles: {},
      pole: (h) => GEO.poles[h] || (GEO.poles[h] = new Cesium.CylinderGeometry({ length: h, topRadius: 0.22, bottomRadius: 0.45, slices: 10, vertexFormat: VF })),
      bar: Cesium.BoxGeometry.fromDimensions({ dimensions: new Cesium.Cartesian3(4.6, 0.9, 1.3), vertexFormat: VF }),
      poleCol: new Cesium.Color(0.55, 0.57, 0.6, 1), barCol: new Cesium.Color(0.3, 0.31, 0.33, 1),
      selCol: new Cesium.Color(1, 0.78, 0.1, 1), editCol: new Cesium.Color(0.35, 0.75, 1, 1),
      app: new Cesium.PerInstanceColorAppearance({ closed: true, translucent: false }),
    };
    return GEO;
  }
  function enuAt(lat, lon, h, hdg) {
    const m = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(lon, lat, h));
    if (hdg) Cesium.Matrix4.multiplyByMatrix3(m, Cesium.Matrix3.fromRotationZ(-hdg * DEG), m);
    return m;
  }
  function mastBeam(m) {
    const t = FL.gAim * DEG;
    const local = new Cesium.Cartesian3(m.ax * Math.cos(t), m.ay * Math.cos(t), -Math.sin(t));
    m.wd = Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(m.enu, local, new Cesium.Cartesian3()), new Cesium.Cartesian3());
  }
  // (re)build one mast: pole + bar primitive, its lamp points and its light beam
  function buildMast(m, sync) {
    const scene = geofs.api.viewer.scene, G = geoms(), proj = fl.data.proj;
    if (m.prim) { fl.mastPrims.delete(m.prim); removePrimitive(m.prim); m.prim = null; }
    [m.lat, m.lon] = proj.inv(m.x, m.y);
    const h = Math.max(6, Math.round(m.h));
    const sel = dev.on && dev.sel === m;
    const shade = 1 - 0.85 * Math.max(0, Math.min(1, fadeFactor));   // GeoFS's night light made the poles glow white
    const col = (c) => Cesium.ColorGeometryInstanceAttribute.fromColor(sel ? G.selCol : (dev.on && m.edited ? G.editCol : new Cesium.Color(c.red * shade, c.green * shade, c.blue * shade, 1)));
    m.shade = shade;
    const inst = [];
    m.ids = [{ kxfl: m, part: 'pole' }, { kxfl: m, part: 'bar' }];
    if (!m.roof) inst.push(new Cesium.GeometryInstance({ id: m.ids[0], geometry: G.pole(h), modelMatrix: enuAt(m.lat, m.lon, m.gh + h / 2), attributes: { color: col(G.poleCol) } }));
    inst.push(new Cesium.GeometryInstance({ id: m.ids[1], geometry: G.bar, modelMatrix: enuAt(m.lat, m.lon, m.gh + h + 0.4, m.aim), attributes: { color: col(G.barCol) } }));
    m.prim = scene.primitives.add(new Cesium.Primitive({ geometryInstances: inst, appearance: G.app, asynchronous: !sync, shadows: Cesium.ShadowMode.DISABLED }));
    fl.mastPrims.add(m.prim);
    // lamps
    const c = fl.lampColl;
    if (c && !c.isDestroyed()) {
      const a = flLampAlpha();
      if (!m.pts) m.pts = [];
      const n = m.lamps;
      for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * (4 / n);
        const [lat, lon] = proj.inv(m.x + m.ax * 0.6 + m.ay * o, m.y + m.ay * 0.6 - m.ax * o);
        const pos = Cesium.Cartesian3.fromDegrees(lon, lat, m.gh + h);
        if (m.pts[i]) { m.pts[i].core.position = pos; m.pts[i].halo.position = pos; continue; }
        const core = c.add({ position: pos, pixelSize: 4 * flFovK * FL.lampSize, color: new Cesium.Color(1, 0.97, 0.9, a),
          scaleByDistance: new Cesium.NearFarScalar(30, 2.2, 8000, 0.55), distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 15000) });
        core._flBase = 1; core._flRGB = [1, 0.97, 0.9]; core._flPx = 4;
        const halo = c.add({ position: pos, pixelSize: 12 * flFovK * FL.lampSize, color: new Cesium.Color(1, 0.85, 0.62, a * 0.22),
          scaleByDistance: new Cesium.NearFarScalar(30, 2.6, 8000, 0.5), distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, 15000) });
        halo._flBase = 0.22; halo._flRGB = [1, 0.85, 0.62]; halo._flPx = 12;
        m.pts[i] = { core, halo };
      }
    }
    m.enu = enuAt(m.lat, m.lon, m.gh + h);
    m.wp = Cesium.Cartesian3.fromDegrees(m.lon, m.lat, m.gh + h - 0.3);
    mastBeam(m);
    flG.lastSel = 0;
  }
  function removeMastVisual(m) {
    if (m.prim) { fl.mastPrims.delete(m.prim); removePrimitive(m.prim); m.prim = null; }
    const c = fl.lampColl;
    if (m.pts && c && !c.isDestroyed()) for (const p of m.pts) { c.remove(p.core); c.remove(p.halo); }
    m.pts = null; m.wp = null;
    flG.lastSel = 0;
  }

  async function flRender() {
    flClearPrims();
    const token = ++fl.renderId;
    const d = fl.data, plan = fl.plan;
    if (!d || !plan) return;
    const scene = geofs.api.viewer.scene;
    const pts = plan.masts.map(m => { const [lat, lon] = d.proj.inv(m.x, m.y); return { lat, lon, m }; });
    const ref = { lat: d.center[0], lon: d.center[1] };
    const ok = await sampleHeights(pts.concat([ref]));
    if (fl.plan !== plan || token !== fl.renderId) return;
    const elev = ok && Number.isFinite(ref.h) ? ref.h : 0;
    for (const p of pts) p.m.gh = ok && Number.isFinite(p.h) ? p.h : elev;
    d.elev = elev;
    fl.lampColl = scene.primitives.add(new Cesium.PointPrimitiveCollection());
    fl.prims.push(fl.lampColl);
    for (const m of plan.masts) buildMast(m, false);
    fl.lampColl.show = flLampAlpha() > 0.01;
    fl.beamsReady = true;
    flEnsureStage();
    if (FL.zones) flRenderZones(plan, d.proj, elev + 0.4);
  }
  function flFadeTick() {
    fadeFactor = computeFade();
    // re-shade the masts when the light changed noticeably (selected / edited masts keep their colour)
    const shade = 1 - 0.85 * Math.max(0, Math.min(1, fadeFactor));
    if (fl.plan) for (const m of fl.plan.masts) {
      if (!m.prim || Math.abs((m.shade ?? -1) - shade) < 0.03 || (dev.on && (dev.sel === m || m.edited))) continue;
      m.shade = shade;
      const p = m.prim;
      if (!p.ready) continue;
      for (const id of m.ids || []) {
        let a = null;
        try { a = p.getGeometryInstanceAttributes(id); } catch (e) { a = null; }
        if (!a) continue;
        const b = id.part === 'pole' ? geoms().poleCol : geoms().barCol;
        a.color = Cesium.ColorGeometryInstanceAttribute.toValue(new Cesium.Color(b.red * shade, b.green * shade, b.blue * shade, 1), a.color);
      }
    }
    const c = fl.lampColl;
    if (!c || c.isDestroyed()) return;
    const a = flLampAlpha();
    c.show = a > 0.01;
    if (!c.show) return;
    for (let i = 0; i < c.length; i++) {
      const p = c.get(i);
      if (p._flRGB) p.color = new Cesium.Color(p._flRGB[0], p._flRGB[1], p._flRGB[2], a * p._flBase);
    }
  }

  // "Show placement zones": keep-out areas and every candidate spot, drawn over the ground
  function flRenderZones(plan, proj, h) {
    const scene = geofs.api.viewer.scene;
    const toCart = (pts) => Cesium.Cartesian3.fromDegreesArrayHeights([].concat(...pts.map(([x, y]) => { const [lat, lon] = proj.inv(x, y); return [lon, lat, h]; })));
    const FVF = Cesium.PerInstanceColorAppearance.FLAT_VERTEX_FORMAT;
    const inst = [];
    const col = (r, g, b, a) => ({ color: Cesium.ColorGeometryInstanceAttribute.fromColor(new Cesium.Color(r, g, b, a)) });
    for (const l of plan.lines) {
      const clean = l.pts.filter((p, i) => i === 0 || Math.hypot(p[0] - l.pts[i - 1][0], p[1] - l.pts[i - 1][1]) > 0.5);
      if (clean.length < 2) continue;
      let width, c;
      if (l.kind === 'runway') { width = FL_STRIP * 2; c = col(1, 0.1, 0.4, 0.13); }
      else {
        const mid = clean[Math.floor(clean.length / 2)];
        let code = 'A';
        for (const s of plan.S) if (Math.hypot(s.x - mid[0], s.y - mid[1]) < 150) code = flMaxCode(code, s.code);
        const C = FL_CODE[code === 'A' ? 'C' : code];
        width = 2 * ((l.kind === 'taxiway' ? C.tw : C.tl) + FL.extraClear);
        c = l.kind === 'taxiway' ? col(1, 0.2, 0.15, 0.2) : col(1, 0.5, 0.1, 0.18);
      }
      try {
        inst.push(new Cesium.GeometryInstance({ geometry: new Cesium.CorridorGeometry({ positions: toCart(clean), width, height: h, vertexFormat: FVF, cornerType: Cesium.CornerType.ROUNDED }), attributes: c }));
      } catch (e) { /* degenerate line */ }
    }
    for (const s of plan.S) {
      try {
        inst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolygonGeometry({ polygonHierarchy: new Cesium.PolygonHierarchy(toCart(flEnvCorners(s))), height: h, perPositionHeight: false, vertexFormat: FVF }),
          attributes: col(1, 0.85, 0.1, 0.22) }));
      } catch (e) { /* skip */ }
    }
    if (inst.length) {
      fl.prims.push(scene.primitives.add(new Cesium.Primitive({
        geometryInstances: inst, asynchronous: true, shadows: Cesium.ShadowMode.DISABLED,
        appearance: new Cesium.PerInstanceColorAppearance({ flat: true, translucent: true,
          renderState: { depthTest: { enabled: false }, depthMask: false, blending: Cesium.BlendingState.ALPHA_BLEND } }),
      })));
    }
    // outlines of the envelopes + nose direction (always on top), and the candidate spots
    const lineInst = [];
    const LVF = Cesium.PolylineColorAppearance.VERTEX_FORMAT;
    for (const s of plan.S) {
      const c = flEnvCorners(s);
      lineInst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolylineGeometry({ positions: toCart(c.concat([c[0]])), width: 1.5, vertexFormat: LVF, arcType: Cesium.ArcType.NONE }), attributes: col(1, 0.85, 0.1, 0.9) }));
      lineInst.push(new Cesium.GeometryInstance({ geometry: new Cesium.PolylineGeometry({ positions: toCart([[s.x, s.y], [s.x + s.fx * 14, s.y + s.fy * 14]]), width: 2.5, vertexFormat: LVF, arcType: Cesium.ArcType.NONE }), attributes: col(1, 1, 1, 0.95) }));
    }
    if (lineInst.length) {
      fl.prims.push(scene.primitives.add(new Cesium.Primitive({
        geometryInstances: lineInst, asynchronous: true, shadows: Cesium.ShadowMode.DISABLED,
        appearance: new Cesium.PolylineColorAppearance({ translucent: true, renderState: { depthTest: { enabled: false }, depthMask: false, blending: Cesium.BlendingState.ALPHA_BLEND } }),
      })));
    }
    const dots = scene.primitives.add(new Cesium.PointPrimitiveCollection());
    fl.prims.push(dots);
    const RC = { stand: [1, 0.85, 0.1], taxi: [1, 0.25, 0.2], runway: [1, 0.1, 0.6], spacing: [0.6, 0.6, 0.6] };
    const dot = (x, y, rgb, size) => {
      const [lat, lon] = proj.inv(x, y);
      dots.add({ position: Cesium.Cartesian3.fromDegrees(lon, lat, h + 1), pixelSize: size, color: new Cesium.Color(rgb[0], rgb[1], rgb[2], 1),
        outlineColor: Cesium.Color.BLACK, outlineWidth: 1, disableDepthTestDistance: Number.POSITIVE_INFINITY });
    };
    for (const c of plan.rejected) dot(c.x, c.y, RC[c.reason] || RC.spacing, 6);
    for (const m of plan.masts) dot(m.x, m.y, m.roof ? [0.3, 0.75, 1] : [0.2, 1, 0.35], 11);
    for (const s of plan.S) dot(s.x, s.y, [1, 1, 1], 4);
  }

  // ---------------------------------------------------------------- ground light (post-process spot lights)
  // The nearest masts (up to FL_MAXG) light the ground through the depth buffer, like the headlights in
  // Lights Lite. Only at night (same dusk/dawn fade as the other airport lights).
  const FL_MAXG = 32;
  const FL_SHADER = `
    uniform sampler2D colorTexture;
    uniform sampler2D depthTexture;
    in vec2 v_textureCoordinates;
    #define MAXF ${FL_MAXG}
    uniform vec4 u_flPos[MAXF];     // xyz eye position, w strength
    uniform vec4 u_flDir[MAXF];     // xyz eye direction
    uniform int u_flN;
    uniform vec4 u_flCone;          // x cos(inner), y cos(outer), z range, w falloff
    uniform vec3 u_flCol;
    uniform vec4 u_flSurf;          // x fill, y texture detail, z paint boost, w soft limit
    uniform float u_flLogDepth;
    uniform float u_flVert;         // light on walls / aircraft sides compared with the ground

    vec3 flRay(vec2 uv) {
      vec4 n = czm_inverseProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
      return normalize(n.xyz / n.w);
    }
    vec4 flSurface(vec2 uv) {
      float raw = czm_unpackDepth(texture(depthTexture, uv));
      if (raw >= 0.9999999) return vec4(0.0);
      vec3 p;
      if (u_flLogDepth > 0.5) {
        float zLin = pow(2.0, raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
        vec3 r = flRay(uv);
        p = r * (zLin / max(-r.z, 1e-4));
      } else {
        float d = czm_readDepth(depthTexture, uv);
        vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, d);
        p = e.xyz / e.w;
      }
      if (length(p) > 200000.0) return vec4(0.0);
      return vec4(p, 1.0);
    }
    vec3 flNormal(vec2 uv, vec3 p) {
      vec2 px = 1.0 / czm_viewport.zw;
      vec4 r = flSurface(uv + vec2(px.x, 0.0));
      vec4 l = flSurface(uv - vec2(px.x, 0.0));
      vec4 t = flSurface(uv + vec2(0.0, px.y));
      vec4 b = flSurface(uv - vec2(0.0, px.y));
      vec3 dx1 = r.xyz - p, dx2 = p - l.xyz, dy1 = t.xyz - p, dy2 = p - b.xyz;
      vec3 dx = (r.w < 0.5) ? dx2 : (l.w < 0.5) ? dx1 : (dot(dx1, dx1) < dot(dx2, dx2) ? dx1 : dx2);
      vec3 dy = (t.w < 0.5) ? dy2 : (b.w < 0.5) ? dy1 : (dot(dy1, dy1) < dot(dy2, dy2) ? dy1 : dy2);
      vec3 n = cross(dx, dy);
      float len = length(n);
      if (len < 1e-8) return -normalize(p);
      n /= len;
      if (dot(n, -p) < 0.0) n = -n;
      return n;
    }
    void main() {
      vec4 color = texture(colorTexture, v_textureCoordinates);
      if (u_flN <= 0) { out_FragColor = color; return; }
      vec4 s = flSurface(v_textureCoordinates);
      if (s.w < 0.5) { out_FragColor = color; return; }
      vec3 p = s.xyz;
      vec3 n = flNormal(v_textureCoordinates, p);
      float spill = 0.0;
      for (int i = 0; i < MAXF; i++) {
        if (i >= u_flN) break;
        vec4 L = u_flPos[i];
        vec3 d = p - L.xyz;
        float dist = length(d);
        if (dist > u_flCone.z || dist < 0.5) continue;
        vec3 dn = d / dist;
        float cone = smoothstep(u_flCone.y, u_flCone.x, dot(dn, u_flDir[i].xyz));
        if (cone <= 0.0) continue;
        float att = 1.0 / (1.0 + dist * dist * u_flCone.w);
        float edge = 1.0 - smoothstep(0.6 * u_flCone.z, u_flCone.z, dist);
        float ndl = max(dot(n, -dn), 0.0);
        spill += L.w * cone * att * edge * ndl;
      }
      // floodlights light the apron: surfaces that face up get it all, walls, fuselages and poles much less
      vec3 upEC = normalize(czm_viewRotation * normalize(czm_viewerPositionWC));
      spill *= mix(u_flVert, 1.0, smoothstep(0.6, 0.92, dot(n, upEC)));
      if (spill < 0.0005) { out_FragColor = color; return; }
      // neutral base light with a little of the ground texture, plus extra on bright paint (stand lines)
      vec3 W = vec3(0.2126, 0.7152, 0.0722);
      vec2 o = 6.0 / czm_viewport.zw;
      float lum = dot(color.rgb, W);
      float mean = (lum
        + dot(texture(colorTexture, v_textureCoordinates + vec2(o.x, 0.0)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates - vec2(o.x, 0.0)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates + vec2(0.0, o.y)).rgb, W)
        + dot(texture(colorTexture, v_textureCoordinates - vec2(0.0, o.y)).rgb, W)) / 5.0;
      float rel = lum / max(mean, 0.004);
      float texMod = clamp(mix(1.0, rel, u_flSurf.y), 0.5, 1.8);
      float paint = smoothstep(1.2, 2.0, rel) * smoothstep(0.008, 0.03, lum - mean);
      vec3 lit = u_flCol * spill * (u_flSurf.x * texMod + u_flSurf.z * paint);
      lit = lit / (1.0 + u_flSurf.w * lit);
      out_FragColor = vec4(color.rgb + max(lit, vec3(0.0)), color.a);
    }`;

  const flG = { stage: null, n: 0, pos: [], dir: [], sel: [], lastSel: 0, failed: false, tmp: null, tmp2: null };
  function flShaderSrc() {
    const v = String((window.Cesium && Cesium.VERSION) || '0').match(/^(\d+)\.(\d+)/);
    const modern = !v || Number(v[1]) > 1 || Number(v[2]) >= 102;
    if (modern) return FL_SHADER;
    return FL_SHADER.replace(/\bin vec2 v_textureCoordinates/, 'varying vec2 v_textureCoordinates')
      .replace(/\btexture\(/g, 'texture2D(').replace(/\bout_FragColor\b/g, 'gl_FragColor');
  }
  function flLightColor() {
    const w = Math.min(1, Math.max(0, FL.gWarm));
    return new Cesium.Cartesian3(1, 0.97 + (0.74 - 0.97) * w, 0.93 + (0.42 - 0.93) * w);
  }
  function flEnsureStage() {
    if (flG.stage || flG.failed) return;
    const scene = geofs.api.viewer.scene;
    try {
      for (let i = 0; i < FL_MAXG; i++) { flG.pos.push(new Cesium.Cartesian4()); flG.dir.push(new Cesium.Cartesian4()); }
      flG.tmp = new Cesium.Cartesian3(); flG.tmp2 = new Cesium.Cartesian3();
      flG.stage = scene.postProcessStages.add(new Cesium.PostProcessStage({
        name: 'kxApronFloodlights',
        fragmentShader: flShaderSrc(),
        uniforms: {
          u_flPos: () => flG.pos,
          u_flDir: () => flG.dir,
          u_flN: () => flG.n,
          u_flCone: () => {
            const outer = Math.min(89, Math.max(5, FL.gBeam / 2));
            const inner = outer * (1 - Math.min(0.95, Math.max(0, FL.gSoft)));
            return new Cesium.Cartesian4(Math.cos(inner * DEG), Math.cos(outer * DEG), FL.gRange, FL.gFalloff * 1e-4);
          },
          u_flCol: flLightColor,
          u_flSurf: () => new Cesium.Cartesian4(FL.gFill, FL.gTexture, FL.gPaint, FL.gSoftLimit),
          u_flVert: () => Math.max(0, FL.gVert),
          u_flLogDepth: () => {
            const fs = scene.frameState;
            return (fs && typeof fs.useLogDepth === 'boolean' ? fs.useLogDepth : !!scene.logarithmicDepthBuffer) ? 1 : 0;
          },
        },
      }));
      scene.preRender.addEventListener(flPreRender);
      // safety net: if the shader breaks rendering, take it out again and restart the render loop
      let checks = 0;
      const guard = setInterval(() => {
        const err = document.querySelector('.cesium-widget-errorPanel');
        if (err && flG.stage) {
          clearInterval(guard);
          try { scene.postProcessStages.remove(flG.stage); } catch (e) { /* ignore */ }
          flG.stage = null; flG.failed = true;
          const v = geofs.api.viewer;
          try { v.useDefaultRenderLoop = false; v.useDefaultRenderLoop = true; } catch (e) { /* ignore */ }
          document.querySelectorAll('.cesium-widget-errorPanel').forEach(el => el.remove());
          fl.gMsg = 'ground light could not start on this GeoFS version';
          log('floodlights: ground light removed after a render error');
        }
        if (++checks > 20) clearInterval(guard);
      }, 500);
    } catch (e) {
      flG.failed = true;
      log('floodlights: ground light stage failed', e);
    }
  }
  // world position + beam direction of every mast (recomputed when the aim angle changes)
  function flMastBeams() {
    const plan = fl.plan;
    if (!plan) return;
    const t = FL.gAim * DEG;
    for (const m of plan.masts) {
      if (!m.enu) continue;
      const local = new Cesium.Cartesian3(m.ax * Math.cos(t), m.ay * Math.cos(t), -Math.sin(t));
      m.wd = Cesium.Cartesian3.normalize(Cesium.Matrix4.multiplyByPointAsVector(m.enu, local, new Cesium.Cartesian3()), new Cesium.Cartesian3());
    }
  }
  function flPreRender(scene) {
    const plan = fl.plan;
    const fade = Math.max(0, fadeFactor);
    if (!FL.enabled || !FL.ground || !plan || !plan.masts.length || fade < 0.01 || !fl.beamsReady) { flG.n = 0; return; }
    const cam = scene.camera.positionWC;
    const now = performance.now();
    if (now - flG.lastSel > 300) {
      flG.lastSel = now;
      const lim = FL.gRange + 1500;
      flG.sel = plan.masts.filter(m => m.wp && m.wd)
        .map(m => ({ m, d: Cesium.Cartesian3.distance(cam, m.wp) }))
        .filter(o => o.d < lim).sort((a, b) => a.d - b.d).slice(0, Math.min(FL_MAXG, FL.gMax)).map(o => o.m);
    }
    const view = scene.camera.viewMatrix;
    const k = fade * FL.gStrength;
    let n = 0;
    for (const m of flG.sel) {
      const p = Cesium.Matrix4.multiplyByPoint(view, m.wp, flG.tmp);
      const d = Cesium.Matrix4.multiplyByPointAsVector(view, m.wd, flG.tmp2);
      Cesium.Cartesian4.fromElements(p.x, p.y, p.z, k * (m.lamps / 3), flG.pos[n]);
      Cesium.Cartesian4.fromElements(d.x, d.y, d.z, 0, flG.dir[n]);
      n++;
    }
    flG.n = n;
    flFovScale(scene);
  }
  // Lamp points have a fixed size in pixels: with a wide field of view the world gets smaller on screen
  // but the points don't, so they look much bigger and brighter. Scale them with the field of view.
  let flFovK = 1;
  function flFovScale(scene) {
    const c = fl.lampColl;
    if (!c || c.isDestroyed()) return;
    let k = 1;
    if (FL.fovComp) {
      const fr = scene.camera.frustum;
      const fovy = (fr && (fr.fovy || fr._fovy)) || 0.8;
      k = Math.tan(30 * DEG) / Math.tan(fovy / 2);
      k = Math.min(1.6, Math.max(0.2, k));
    }
    if (Math.abs(k - flFovK) / flFovK < 0.02 && !c._flDirty) return;
    flFovK = k; c._flDirty = false;
    for (let i = 0; i < c.length; i++) {
      const p = c.get(i);
      if (p._flPx) p.pixelSize = Math.max(1, p._flPx * k * FL.lampSize);
    }
  }

  // ---------------------------------------------------------------- airport selection + build
  function flNearestAirport() {
    const near = geofs.runways && geofs.runways.nearRunways;
    if (!near) return null;
    const [lat, lon] = aircraftLatLon();
    const p = makeProj(lat, lon);
    let best = null;
    for (const id in near) {
      const r = near[id];
      if (!r || !r.icao) continue;
      const g = runwayGeo(r);
      if (!g) continue;
      const mid = [(g.t1[0] + g.t2[0]) / 2, (g.t1[1] + g.t2[1]) / 2];
      const d = Math.hypot(...p.fwd(mid[0], mid[1]));
      if (!best || d < best.d) best = { icao: String(r.icao).toUpperCase(), d, lat: mid[0], lon: mid[1] };
    }
    return best;
  }
  function flReplan() {
    const d = fl.data;
    if (!d) return;
    const plan = flPlan(d.stands, d.ways, d.net, d.proj, { spacing: FL.spacing, headDist: FL.headDist, extraClear: FL.extraClear, height: FL.height });
    applyEdits(plan, d.proj, fl.icao);
    fl.plan = plan;
    const roof = plan.masts.filter(m => m.roof).length, ed = plan.masts.filter(m => m.edited).length;
    fl.msg = `${fl.icao}: ${d.stands.length} stands (${d.src}) · ${plan.masts.length} masts${roof ? ` (${roof} on buildings)` : ''}${ed ? ` · ${ed} edited` : ''}`
      + (d.ways ? '' : '\nno OpenStreetMap: taxiway check from Charts only');
    flRender().catch(e => log('render failed', e));
  }
  async function flBuild(ap) {
    fl.busy = true; fl.icao = ap.icao; fl.status = 'loading'; fl.msg = ap.icao + ': loading stands…';
    flClearPrims(); fl.plan = null; fl.data = null;
    try {
      const ch = await flCharts(ap.icao);
      let stands = ch ? ch.stands : [];
      let src = 'Charts';
      let lat0 = ap.lat, lon0 = ap.lon, bbox;
      if (stands.length) {
        const la = stands.map(s => s.lat), lo = stands.map(s => s.lon);
        lat0 = (Math.min(...la) + Math.max(...la)) / 2; lon0 = (Math.min(...lo) + Math.max(...lo)) / 2;
        const m = 0.006, ml = m / Math.cos(lat0 * DEG);
        bbox = [Math.min(...la) - m, Math.min(...lo) - ml, Math.max(...la) + m, Math.max(...lo) + ml];
      } else {
        const m = 0.025, ml = m / Math.cos(lat0 * DEG);
        bbox = [lat0 - m, lon0 - ml, lat0 + m, lon0 + ml];
      }
      fl.msg = ap.icao + ': loading OpenStreetMap…';
      const ways = await flOsm(bbox);
      if (fl.icao !== ap.icao) return;
      const proj = makeProj(lat0, lon0);
      if (!stands.length && ways) { stands = flStandsFromOsm(ways, proj); src = 'OpenStreetMap'; }
      if (!stands.length && !editsFor(ap.icao).added.length) {
        fl.status = 'none';
        fl.msg = ch === null && !ways ? ap.icao + ': data not reachable (retrying later)' : ap.icao + ': no stand data for this airport';
        if (ch === null && !ways) fl.icao = null;
        return;
      }
      fl.data = { stands, ways, net: ch ? ch.net : [], proj, center: [lat0, lon0], src };
      fl.status = 'ready';
      flReplan();
    } catch (e) {
      log('failed', e);
      fl.status = 'error'; fl.msg = ap.icao + ': failed (' + (e && e.message) + ')'; fl.icao = null;
    } finally { fl.busy = false; fl.lastTry = Date.now(); }
  }
  function flTick() {
    if (!FL.enabled) { if (fl.icao || fl.prims.length || fl.mastPrims.size) flClear(); fl.msg = 'off'; return; }
    if (fl.busy) return;
    const ap = flNearestAirport();
    if (!ap || ap.d > 9000) {
      if (fl.icao && fl.data) {
        const [lat, lon] = aircraftLatLon();
        if (Math.hypot(...makeProj(lat, lon).fwd(fl.data.center[0], fl.data.center[1])) > 20000) flClear();
      }
      if (!fl.icao) fl.msg = 'no airport nearby';
      return;
    }
    if (ap.icao === fl.icao) return;
    if (!fl.icao && Date.now() - fl.lastTry < 30000 && fl.status !== 'idle') return;
    flBuild(ap);
  }

  // ---------------------------------------------------------------- dev mode: move / turn / add / remove masts
  const dev = { on: false, sel: null, drag: null, raf: 0, refine: 0 };
  function canvasPos(e) {
    const cv = geofs.api.viewer.scene.canvas, r = cv.getBoundingClientRect();
    return new Cesium.Cartesian2(e.clientX - r.left, e.clientY - r.top);
  }
  // point on the terrain under the mouse (ignores buildings, aircraft and the masts themselves)
  function groundAt(pos) {
    const scene = geofs.api.viewer.scene;
    const ray = scene.camera.getPickRay(pos);
    const p = ray && scene.globe.pick(ray, scene);
    if (!p) return null;
    const c = Cesium.Cartographic.fromCartesian(p);
    return c ? { lat: c.latitude / DEG, lon: c.longitude / DEG, h: c.height } : null;
  }
  function groundHeightNow(lat, lon) {
    try { const h = geofs.api.viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(lon, lat)); return Number.isFinite(h) ? h : null; } catch (e) { return null; }
  }
  function select(m) {
    const old = dev.sel;
    dev.sel = m;
    if (old && old !== m && old.prim) buildMast(old, true);
    if (m) buildMast(m, true);
    devUI();
  }
  // precise terrain height after a move (the live height comes from the tiles that are loaded)
  function refineHeight(m) {
    clearTimeout(dev.refine);
    dev.refine = setTimeout(async () => {
      const p = { lat: m.lat, lon: m.lon };
      if (await sampleHeights([p]) && Number.isFinite(p.h) && Math.abs(p.h - m.gh) > 0.05 && m.prim) { m.gh = p.h; buildMast(m, true); }
    }, 250);
  }
  function moveMastTo(m, x, y, h) {
    m.x = x; m.y = y;
    const [lat, lon] = fl.data.proj.inv(x, y);
    const gh = Number.isFinite(h) ? h : groundHeightNow(lat, lon);
    if (Number.isFinite(gh)) m.gh = gh;
    m.roof = false;
    buildMast(m, true);
  }
  function onPointerDown(e) {
    if (!dev.on || e.button !== 0 || !fl.plan) return;
    const scene = geofs.api.viewer.scene;
    if (e.target !== scene.canvas) return;
    const pos = canvasPos(e);
    let picked = null;
    try { picked = scene.pick(pos); } catch (err) { picked = null; }
    const m = picked && picked.id && picked.id.kxfl;
    if (m) {
      select(m);
      const g = groundAt(pos);
      dev.drag = { m, dx: g ? m.x - fl.data.proj.fwd(g.lat, g.lon)[0] : 0, dy: g ? m.y - fl.data.proj.fwd(g.lat, g.lon)[1] : 0, moved: false };
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (e.shiftKey) {
      const g = groundAt(pos);
      if (!g) return;
      addMast(g);
      e.preventDefault(); e.stopImmediatePropagation();
      return;
    }
    if (dev.sel) select(null);
  }
  function onPointerMove(e) {
    if (!dev.drag) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const pos = canvasPos(e);
    if (dev.raf) return;
    dev.raf = requestAnimationFrame(() => {
      dev.raf = 0;
      const d = dev.drag;
      if (!d) return;
      const g = groundAt(pos);
      if (!g) return;
      const [x, y] = fl.data.proj.fwd(g.lat, g.lon);
      moveMastTo(d.m, x + d.dx, y + d.dy, d.dx || d.dy ? null : g.h);
      d.moved = true;
      devUI();
    });
  }
  function onPointerUp(e) {
    if (!dev.drag) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const d = dev.drag;
    dev.drag = null;
    if (d.moved) { recordEdit(d.m); refineHeight(d.m); flStatusRefresh(); }
  }
  function addMast(g) {
    const proj = fl.data.proj;
    const [x, y] = proj.fwd(g.lat, g.lon);
    // aim at the nearest stand, otherwise the way the camera looks
    let aim = geofs.api.viewer.scene.camera.heading / DEG, best = 150;
    for (const s of fl.plan.S || []) { const d = Math.hypot(s.x - x, s.y - y); if (d < best) { best = d; aim = Math.atan2(s.x - x, s.y - y) / DEG; } }
    const key = 'add:' + Date.now().toString(36);
    const m = { x, y, src: [], code: 'D', h: 26 * FL.height, lamps: 3, key, added: true, edited: true, gh: g.h, uid: Date.now() };
    setAim(m, aim);
    fl.plan.masts.push(m);
    const E = editsFor(fl.icao, true);
    E.added.push({ key, lat: r6(g.lat), lon: r6(g.lon), aim: Math.round(m.aim * 10) / 10, h: 26, code: 'D', lamps: 3 });
    edSave();
    buildMast(m, true);
    select(m);
    refineHeight(m);
    flStatusRefresh();
  }
  function deleteMast(m) {
    const E = editsFor(fl.icao, true);
    if (m.added) E.added = E.added.filter(a => a.key !== m.key);
    else { delete E.moved[m.key]; if (!E.removed.includes(m.key)) E.removed.push(m.key); }
    edSave();
    removeMastVisual(m);
    fl.plan.masts = fl.plan.masts.filter(x => x !== m);
    dev.sel = null;
    devUI(); flStatusRefresh();
  }
  function onKey(e) {
    if (!dev.on || !dev.sel) return;
    const t = (document.activeElement && document.activeElement.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t)) return;
    const m = dev.sel, step = e.shiftKey ? 5 : 1;
    const hd = geofs.api.viewer.scene.camera.heading;
    const fx = Math.sin(hd), fy = Math.cos(hd), rx = Math.cos(hd), ry = -Math.sin(hd);
    let handled = true;
    switch (e.code) {
      case 'ArrowUp': moveMastTo(m, m.x + fx * step, m.y + fy * step); break;
      case 'ArrowDown': moveMastTo(m, m.x - fx * step, m.y - fy * step); break;
      case 'ArrowRight': moveMastTo(m, m.x + rx * step, m.y + ry * step); break;
      case 'ArrowLeft': moveMastTo(m, m.x - rx * step, m.y - ry * step); break;
      case 'KeyQ': setAim(m, m.aim - (e.shiftKey ? 1 : 5)); buildMast(m, true); break;
      case 'KeyE': setAim(m, m.aim + (e.shiftKey ? 1 : 5)); buildMast(m, true); break;
      case 'Delete': case 'Backspace': deleteMast(m); break;
      case 'Escape': select(null); break;
      default: handled = false;
    }
    if (!handled) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (dev.sel === m) { recordEdit(m); refineHeight(m); devUI(); }
  }
  function onKeyUp(e) {
    if (dev.on && dev.sel && /^(Arrow|Key[QE]$|Delete|Backspace|Escape)/.test(e.code)) e.stopImmediatePropagation();
  }
  function setDev(on) {
    dev.on = !!on;
    if (!dev.on) { dev.sel = null; dev.drag = null; }
    if (fl.plan) for (const m of fl.plan.masts) if (m.prim) buildMast(m, true);
    devUI();
  }
  function resetAirport() {
    if (!fl.icao) return;
    delete EDITS[fl.icao];
    edSave();
    dev.sel = null;
    flReplan();
  }

  // ---------------------------------------------------------------- copy / paste all settings (to share them)
  function exportText() {
    return JSON.stringify({ script: 'GeoFS Apron Floodlights Dev', version: VERSION, settings: FL, edits: EDITS });
  }
  async function copyText(txt) {
    try { await navigator.clipboard.writeText(txt); return true; } catch (e) { /* fallback */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) return true;
    } catch (e) { /* fallback */ }
    window.prompt('Copy these settings:', txt);
    return false;
  }
  function importText(txt) {
    const js = JSON.parse(txt);
    if (!js || typeof js !== 'object') throw new Error('not settings');
    if (js.settings) { for (const k in FL_DEF) if (js.settings[k] !== undefined) FL[k] = js.settings[k]; flSave(); }
    if (js.edits && typeof js.edits === 'object') { for (const k in js.edits) EDITS[k] = js.edits[k]; edSave(); }
    if (fl.data) flReplan();
  }

  // ---------------------------------------------------------------- panel (FLOODLIGHTS button / Alt+J)
  let P = null, statusEl = null, devBox = null;
  const inputs = [];
  function css() {
    if (document.getElementById('kxfl-css')) return;
    const st = document.createElement('style');
    st.id = 'kxfl-css';
    st.textContent = `
      #kxfl-panel { position: fixed; z-index: 100000; width: 310px; max-height: 84vh; overflow: auto; background: rgba(14,16,20,.95);
        color: #e8eaed; border: 1px solid #2c323b; border-radius: 10px; box-shadow: 0 12px 40px rgba(0,0,0,.55);
        font: 12px/1.3 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; user-select: none; }
      #kxfl-panel .h { display: flex; align-items: center; gap: 6px; padding: 7px 8px 7px 10px; background: #181c22; border-bottom: 1px solid #2c323b;
        cursor: grab; font-weight: 700; letter-spacing: .4px; text-transform: uppercase; font-size: 11px; color: #9aa3ad; position: sticky; top: 0; z-index: 1; }
      #kxfl-panel .h span { flex: 1; }
      #kxfl-panel .h button { background: none; border: 0; color: #9aa3ad; cursor: pointer; font-size: 14px; padding: 0 4px; }
      #kxfl-panel .h button:hover { color: #fff; }
      #kxfl-panel .b { padding: 8px 10px 10px; }
      #kxfl-panel details { border: 1px solid rgba(255,255,255,.07); border-radius: 6px; margin: 0 0 6px; background: rgba(255,255,255,.015); }
      #kxfl-panel summary { padding: 6px 8px; cursor: pointer; color: #6cb6ff; font-size: 10.5px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; }
      #kxfl-panel details[open] > summary { border-bottom: 1px solid rgba(255,255,255,.07); }
      #kxfl-panel .sb { padding: 4px 8px 8px; }
      #kxfl-panel .r { display: grid; grid-template-columns: 112px 1fr 40px; align-items: center; gap: 6px; padding: 3px 0; }
      #kxfl-panel .r label { color: #c3c9d0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      #kxfl-panel .r input[type=range] { width: 100%; accent-color: #6cb6ff; margin: 0; }
      #kxfl-panel .r .v { text-align: right; font: 11px ui-monospace, Consolas, monospace; color: #8fd18f; }
      #kxfl-panel .c { display: flex; align-items: center; justify-content: space-between; padding: 4px 0; color: #c3c9d0; cursor: pointer; }
      #kxfl-panel .c input { accent-color: #6cb6ff; width: 16px; height: 16px; margin: 0; }
      #kxfl-panel .btns { display: flex; gap: 6px; margin-top: 8px; }
      #kxfl-panel .btns button, #kxfl-panel .big { flex: 1; height: 28px; border-radius: 6px; border: 1px solid #2c323b; background: #20252d; color: #e8eaed; cursor: pointer; font-weight: 600; font-size: 12px; }
      #kxfl-panel .btns button:hover, #kxfl-panel .big:hover { border-color: #46505c; }
      #kxfl-panel .big { width: 100%; height: 32px; margin: 2px 0 6px; }
      #kxfl-panel .big.on { background: #6cb6ff; color: #06192b; border-color: transparent; }
      #kxfl-panel .note { color: #8d949e; font-size: 11px; line-height: 1.45; margin: 4px 0; }
      #kxfl-panel .note b { color: #c3c9d0; font-weight: 600; }
      #kxfl-panel .sel { margin: 6px 0; padding: 6px 8px; border-radius: 6px; background: rgba(255,200,40,.08); border: 1px solid rgba(255,200,40,.25); color: #f1d27a; font: 11px ui-monospace, Consolas, monospace; white-space: pre-line; }
      #kxfl-panel .st { margin-top: 8px; color: #8d949e; font: 11px ui-monospace, Consolas, monospace; white-space: pre-line; }`;
    document.head.appendChild(st);
  }
  function buildPanel() {
    css();
    P = document.createElement('div');
    P.id = 'kxfl-panel';
    P.innerHTML = '<div class="h"><span>Apron floodlights dev</span><button title="Close (Alt+J)">✕</button></div><div class="b"></div>';
    const body = P.querySelector('.b');
    ['keydown', 'keyup', 'keypress', 'wheel'].forEach(t => P.addEventListener(t, e => e.stopPropagation()));
    P.querySelector('.h button').onclick = () => togglePanel(false);
    const head = P.querySelector('.h');
    head.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      const r = P.getBoundingClientRect(), sx = e.clientX, sy = e.clientY;
      const mv = (ev) => { P.style.left = Math.max(0, r.left + ev.clientX - sx) + 'px'; P.style.top = Math.max(0, r.top + ev.clientY - sy) + 'px'; };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); UI.x = parseFloat(P.style.left); UI.y = parseFloat(P.style.top); uiSave(); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
    P.style.left = (UI.x != null ? UI.x : Math.max(0, window.innerWidth - 330)) + 'px';
    P.style.top = (UI.y != null ? UI.y : 70) + 'px';

    const sec = (title, open) => {
      const d = document.createElement('details');
      d.open = UI.open[title] != null ? !!UI.open[title] : !!open;
      d.addEventListener('toggle', () => { UI.open[title] = d.open; uiSave(); });
      const s = document.createElement('summary'); s.textContent = title; d.appendChild(s);
      const b = document.createElement('div'); b.className = 'sb'; d.appendChild(b);
      body.appendChild(d);
      return b;
    };
    let replanTimer = null;
    const replanSoon = () => { clearTimeout(replanTimer); replanTimer = setTimeout(() => { if (fl.data) flReplan(); }, 250); };
    const sl = (box, label, key, min, max, step, onChange, title, live) => {
      const r = document.createElement('div'); r.className = 'r'; if (title) r.title = title;
      const l = document.createElement('label'); l.textContent = label;
      const i = document.createElement('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = FL[key];
      const v = document.createElement('span'); v.className = 'v';
      const fmt = x => (step >= 1 ? String(Math.round(x)) : (+x).toFixed(step < 0.1 ? 2 : 1));
      v.textContent = fmt(FL[key]);
      i.oninput = () => { v.textContent = fmt(i.value); if (live !== false) { FL[key] = parseFloat(i.value); if (onChange && live) onChange(); } };
      i.onchange = () => { FL[key] = parseFloat(i.value); flSave(); if (onChange) onChange(); };
      inputs.push(() => { i.value = FL[key]; v.textContent = fmt(FL[key]); });
      r.appendChild(l); r.appendChild(i); r.appendChild(v); box.appendChild(r);
    };
    const ck = (box, label, key, onChange, title) => {
      const r = document.createElement('label'); r.className = 'c'; if (title) r.title = title;
      r.appendChild(document.createTextNode(label));
      const i = document.createElement('input'); i.type = 'checkbox'; i.checked = !!FL[key];
      i.onchange = () => { FL[key] = i.checked; flSave(); if (onChange) onChange(); };
      inputs.push(() => { i.checked = !!FL[key]; });
      r.appendChild(i); box.appendChild(r);
    };
    const lampsDirty = () => { if (fl.lampColl) fl.lampColl._flDirty = true; };
    const beams = () => { if (fl.plan) for (const m of fl.plan.masts) if (m.enu) mastBeam(m); };

    const s1 = sec('Masts', true);
    ck(s1, 'Floodlight masts', 'enabled', () => { if (!FL.enabled) flClear(); else fl.lastTry = 0; });
    ck(s1, 'Show placement zones', 'zones', () => { if (fl.data) flRender(); },
      'Yellow = stand envelope (wingspan + wingtip clearance), red = taxiway, orange = taxilane, pink = runway strip. Dots: green = mast, blue = mast on a building, grey = too close to another mast, other colours = rejected spot.');
    sl(s1, 'Mast spacing (m)', 'spacing', 30, 160, 5, replanSoon, 'Minimum distance between two masts', false);
    sl(s1, 'Head of stand (m)', 'headDist', 5, 45, 1, replanSoon, 'How far in front of the parked aircraft\'s nose the masts stand', false);
    sl(s1, 'Extra clearance (m)', 'extraClear', 0, 15, 0.5, replanSoon, 'Added to the ICAO wingtip and taxiway clearances', false);
    sl(s1, 'Mast height', 'height', 0.6, 1.5, 0.05, replanSoon, null, false);

    const s2 = sec('Light on the ground (night)', false);
    ck(s2, 'Light the ground', 'ground');
    sl(s2, 'Strength', 'gStrength', 0, 6, 0.05, null, null, true);
    sl(s2, 'Reach (m)', 'gRange', 40, 400, 5, null, 'How far the light reaches from the mast', true);
    sl(s2, 'Falloff', 'gFalloff', 0, 20, 0.1, null, 'How fast the light gets weaker with distance (0 = even pool)', true);
    sl(s2, 'Aim down (°)', 'gAim', 10, 90, 1, beams, '90 = straight down, lower = further forward over the stands', true);
    sl(s2, 'Beam width (°)', 'gBeam', 20, 170, 1, null, null, true);
    sl(s2, 'Edge softness', 'gSoft', 0, 0.95, 0.01, null, '0 = hard edge of the light pool, higher = softer', true);
    sl(s2, 'Warmth', 'gWarm', 0, 1, 0.01, null, '0 = white LED, 1 = orange sodium', true);
    sl(s2, 'Base light', 'gFill', 0, 3, 0.05, null, 'How much the lit ground brightens overall', true);
    sl(s2, 'Ground texture', 'gTexture', 0, 1, 0.01, null, 'How much of the ground texture shows through the light', true);
    sl(s2, 'Paint / markings', 'gPaint', 0, 3, 0.05, null, 'Extra light on stand lines and other bright markings', true);
    sl(s2, 'Highlight limit', 'gSoftLimit', 0, 2, 0.05, null, 'Higher = bright spots under the mast are toned down more', true);
    sl(s2, 'Aircraft & walls', 'gVert', 0, 1, 0.01, null, 'How much light falls on aircraft sides, poles and walls (the apron itself always gets all of it)', true);
    sl(s2, 'Masts lit at once', 'gMax', 4, FL_MAXG, 1, null, 'Nearest masts that light the ground (more = heavier on the GPU)', true);

    const s3 = sec('Lamp heads', false);
    sl(s3, 'Lamp brightness', 'brightness', 0, 2, 0.05, flFadeTick, null, true);
    sl(s3, 'Lamp size', 'lampSize', 0.3, 2, 0.05, lampsDirty, null, true);
    ck(s3, 'Size follows FOV', 'fovComp', lampsDirty, 'Lamps keep the same size relative to the scene when you change the field of view');

    devBox = sec('Dev mode: edit masts', false);

    const btns = document.createElement('div'); btns.className = 'btns';
    const copy = document.createElement('button'); copy.textContent = 'Copy settings';
    copy.title = 'Puts all settings and your mast changes on the clipboard, so you can share them';
    copy.onclick = async () => { const ok = await copyText(exportText()); copy.textContent = ok ? 'Copied ✓' : 'Copy settings'; setTimeout(() => { copy.textContent = 'Copy settings'; }, 1600); };
    const paste = document.createElement('button'); paste.textContent = 'Paste settings';
    paste.title = 'Load settings someone shared with you';
    paste.onclick = () => {
      const txt = window.prompt('Paste the settings text:');
      if (!txt) return;
      try { importText(txt); inputs.forEach(f => f()); paste.textContent = 'Loaded ✓'; } catch (e) { paste.textContent = 'Not valid'; }
      setTimeout(() => { paste.textContent = 'Paste settings'; }, 1600);
    };
    const def = document.createElement('button'); def.textContent = 'Defaults';
    def.title = 'All settings back to default (your mast changes stay)';
    def.onclick = () => { Object.assign(FL, FL_DEF); flSave(); inputs.forEach(f => f()); lampsDirty(); flFadeTick(); if (fl.data) flReplan(); };
    btns.appendChild(copy); btns.appendChild(paste); btns.appendChild(def);
    body.appendChild(btns);
    statusEl = document.createElement('div'); statusEl.className = 'st'; body.appendChild(statusEl);
    devUI();
    flStatusRefresh();
  }
  function devUI() {
    if (!devBox) return;
    devBox.innerHTML = '';
    const b = document.createElement('button');
    b.className = 'big' + (dev.on ? ' on' : '');
    b.textContent = dev.on ? 'DEV MODE ON' : 'TURN DEV MODE ON';
    b.onclick = () => setDev(!dev.on);
    devBox.appendChild(b);
    const n = document.createElement('div');
    n.className = 'note';
    n.innerHTML = dev.on
      ? '<b>Click</b> a mast to select it, <b>drag</b> it to move it (it stays on the ground).<br><b>Arrow keys</b> move 1 m (Shift: 5 m), <b>Q / E</b> turn 5° (Shift: 1°), <b>Delete</b> removes it, <b>Esc</b> deselects.<br><b>Shift + click</b> on the ground adds a mast. Edited masts are blue.'
      : 'Move, turn, add or remove masts. Changes are saved per airport and included in Copy settings.';
    devBox.appendChild(n);
    if (dev.on && dev.sel) {
      const m = dev.sel, s = document.createElement('div');
      s.className = 'sel';
      s.textContent = `Selected mast${m.added ? ' (added)' : ''}\n${m.lat.toFixed(6)}, ${m.lon.toFixed(6)}\naims ${Math.round(m.aim)}° · ${Math.round(m.h)} m · ground ${Number.isFinite(m.gh) ? m.gh.toFixed(1) : '?'} m`;
      devBox.appendChild(s);
    }
    if (dev.on) {
      const row = document.createElement('div'); row.className = 'btns';
      const del = document.createElement('button'); del.textContent = 'Delete selected';
      del.disabled = !dev.sel; del.onclick = () => { if (dev.sel) deleteMast(dev.sel); };
      const rs = document.createElement('button'); rs.textContent = 'Undo all here';
      rs.title = 'Remove all your changes at this airport';
      rs.onclick = () => { if (window.confirm(`Remove all mast changes at ${fl.icao || 'this airport'}?`)) resetAirport(); };
      row.appendChild(del); row.appendChild(rs); devBox.appendChild(row);
    }
  }
  function flStatusRefresh() {
    if (!statusEl) return;
    statusEl.textContent = (fl.msg || '…') + (fl.gMsg ? '\n' + fl.gMsg : (FL.ground && flG.stage ? `\nground light: ${flG.n} masts lit` : ''));
  }
  function togglePanel(on) {
    const show = on == null ? !(P && P.isConnected) : on;
    if (show) {
      if (!P) buildPanel();
      const fs = document.fullscreenElement;
      const host = fs && !/^(CANVAS|VIDEO|IMG|IFRAME)$/.test(fs.tagName) ? fs : document.body;
      if (P.parentNode !== host) host.appendChild(P);
      flStatusRefresh();
    } else if (P) P.remove();
    const btn = document.getElementById('kxfl-bar-btn');
    if (btn) btn.classList.toggle('mdl-button--colored', show);
  }
  document.addEventListener('fullscreenchange', () => { if (P && P.isConnected) togglePanel(true); });
  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.code !== 'KeyJ') return;
    const t = (document.activeElement && document.activeElement.tagName) || '';
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t)) return;
    e.preventDefault(); e.stopPropagation();
    togglePanel();
  }, true);

  // bottom-bar button
  function insertButton() {
    if (document.getElementById('kxfl-bar-btn')) return true;
    const bar = document.querySelector('.geofs-ui-bottom');
    if (!bar) return false;
    const b = document.createElement('button');
    b.id = 'kxfl-bar-btn';
    b.className = 'mdl-button mdl-js-button geofs-f-standard-ui';
    b.type = 'button';
    b.title = 'Apron floodlights (Alt+J)';
    b.textContent = 'FLOODLIGHTS';
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); togglePanel(); });
    bar.appendChild(b);
    return true;
  }

  // ---------------------------------------------------------------- start
  window.geofsApronFloodlights = {
    version: VERSION, settings: FL, state: fl, edits: () => EDITS,
    plan: () => fl.plan, rebuild() { flClear(); fl.lastTry = 0; flTick(); },
    copySettings: () => copyText(exportText()), exportSettings: exportText, importSettings: importText,
    _geom: { flPlan, flFromCharts, flStandsFromOsm },
  };
  const boot = setInterval(() => {
    if (typeof Cesium === 'undefined' || !window.geofs || !geofs.api || !geofs.api.viewer || !geofs.runways) return;
    clearInterval(boot);
    fadeFactor = computeFade();
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    setInterval(() => { try { flTick(); } catch (e) { log('tick', e); } flStatusRefresh(); }, 2000);
    setInterval(flFadeTick, 2000);
    setInterval(insertButton, 1500);
    insertButton();
    log('v' + VERSION + ' ready (Alt+J)');
  }, 1000);
})();
// ==UserScript==
// @name         GeoFS Airport Lighting
// @namespace    geofs-airport-lighting
// @version      1.1.0
// @description  Realistic airport lighting and night ground for GeoFS v4: dense, OpenStreetMap-aligned taxiway and runway lights (edge, centerline, TDZ, approach, working PAPI, displaced thresholds, dusk/dawn fade) plus a softly lit ground at night instead of pitch black. Settings: button in the bottom bar or Alt+L.
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://geo-fs.com/geofs.php*
// @match        https://beta.geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @run-at       document-idle
// @noframes
// @license      MIT
// ==/UserScript==

/*  GeoFS Airport Lighting
 *  - Airport lights: taxiway centerline / edge lights and full runway lighting, placed from
 *    OpenStreetMap where available (falls back to GeoFS data), with a working PAPI.
 *  - Night ground: the ground near airports stays softly visible at night instead of pitch
 *    black, and terrain tiles keep loading at full detail.
 *  Open the settings with the button in the bottom bar or Alt+L. Everything is saved.
 *  Console: airportLightsFix.stats(), gfsNightFix.report()
 */

(function () {
  'use strict';
  if (window.__geofsAirportLighting) return;
  window.__geofsAirportLighting = true;

    // =====================================================================
    //  small UI kit (bottom-bar button + panel style)
    //  Bar button 34x34 like the BTV button, dark panels in BTV style.
    // =====================================================================
    const KX = (() => {
        const STYLE_ID = 'kx-base-style-v1';
        const CSS = `
.kx-barbtn,.kx-barbtn:hover,.kx-barbtn:focus,.kx-barbtn:focus-visible,.kx-barbtn:active{
  display:inline-flex!important;align-items:center;justify-content:center;vertical-align:middle;
  width:34px!important;min-width:34px!important;max-width:34px!important;height:34px!important;
  padding:3px!important;margin:0 0 0 6px!important;box-sizing:border-box!important;
  background:#fff;border:0!important;outline:0!important;box-shadow:none!important;border-radius:6px!important;
  cursor:pointer;pointer-events:auto;-webkit-appearance:none!important;appearance:none!important;flex:none!important}
.kx-barbtn.kx-on{background:#d9d9d9}
.kx-barbtn::-moz-focus-inner{border:0!important}
.kx-barbtn svg{display:block;width:28px;height:28px;pointer-events:none}
.kx-barbtn.kx-float{position:fixed;bottom:8px;z-index:2147483646}
.kx-panel{position:fixed;z-index:2147483645;display:none;box-sizing:border-box;background:rgba(16,18,22,.99);color:#ddd;
  border:1px solid rgba(255,255,255,.20);border-radius:9px;box-shadow:0 7px 24px rgba(0,0,0,.55);
  font:11px/1.35 Arial,Helvetica,sans-serif;user-select:none;text-align:left}
.kx-panel.kx-open{display:block}
.kx-panel *{box-sizing:border-box}
.kx-head{display:flex;align-items:center;gap:8px;padding:7px 9px;background:rgba(45,49,56,.99);
  border-bottom:1px solid rgba(255,255,255,.11);border-radius:9px 9px 0 0;color:#f2f2f2;
  font-weight:800;font-size:12px;letter-spacing:.7px;cursor:grab;touch-action:none}
.kx-head:active{cursor:grabbing}
.kx-head .kx-sub{margin-left:auto;color:#9ba2ab;font:9px monospace;letter-spacing:0;font-weight:400}
.kx-x{all:unset;cursor:pointer;color:#cfd3d8;font-size:16px;line-height:1;padding:0 3px}
.kx-x:hover{color:#fff}
.kx-body{padding:7px;display:flex;gap:6px;align-items:flex-start}
.kx-col{display:flex;flex-direction:column;gap:6px;width:236px}
.kx-sec{padding:6px 7px;border:1px solid rgba(255,255,255,.09);border-radius:5px;background:rgba(255,255,255,.02)}
.kx-sec h4{margin:0 0 4px;display:flex;align-items:center;justify-content:space-between;gap:6px;
  color:#aeb5bd;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase}
.kx-sec.kx-off>:not(h4):not(.kx-keep){opacity:.45;pointer-events:none}
.kx-panel textarea{display:block;width:100%;height:58px;resize:none;margin:3px 0 0;padding:4px 6px;border:1px solid #575e68;border-radius:4px;
  background:#111318;color:#d9e6ee;font:11px/1.35 monospace;user-select:text;outline:0}
.kx-panel textarea:focus{border-color:#5d9ac2}
.kx-panel textarea:disabled{opacity:.5}
.kx-row{display:flex;align-items:center;justify-content:space-between;gap:6px;margin:2px 0;min-height:20px}
.kx-row>label{flex:1;color:#cfd3d8;cursor:pointer}
.kx-row>span.kx-l{flex:1;color:#cfd3d8}
.kx-val{color:#72e4a0;font:11px monospace;text-align:right;min-width:42px;white-space:nowrap}
.kx-mut{color:#8d949d;font-size:10px;line-height:1.3}
.kx-readout{color:#72e4a0;font:10px/1.4 monospace;margin-top:3px}
.kx-warn{color:#ffb24c}.kx-bad{color:#ff6b6b}.kx-good{color:#72e4a0}
.kx-panel input[type=range]{flex:1;min-width:60px;accent-color:#5d9ac2;height:14px;margin:0;cursor:pointer}
.kx-panel input[type=number],.kx-panel input[type=text]{width:62px;height:22px;padding:2px 5px;border:1px solid #575e68;
  border-radius:4px;background:#111318;color:#ffb24c;font:11px monospace;user-select:text;margin:0}
.kx-panel input[type=checkbox]{accent-color:#5d9ac2;width:13px;height:13px;margin:0;cursor:pointer}
.kx-panel input.kx-sw{-webkit-appearance:none;appearance:none;width:28px;height:15px;flex:none;border-radius:8px;
  background:#3a3f47;border:1px solid #575e68;position:relative;cursor:pointer;margin:0;transition:background .15s}
.kx-panel input.kx-sw::after{content:'';position:absolute;top:1px;left:1px;width:11px;height:11px;border-radius:50%;
  background:#aeb5bd;transition:left .15s,background .15s}
.kx-panel input.kx-sw:checked{background:#23445a;border-color:#5d9ac2}
.kx-panel input.kx-sw:checked::after{left:14px;background:#72e4a0}
.kx-btn{min-height:22px;padding:2px 8px;border:1px solid #575e68;border-radius:4px;background:#30343b;color:#e7e7e7;
  cursor:pointer;font:700 9px Arial,Helvetica,sans-serif;letter-spacing:.3px;white-space:nowrap;margin:0}
.kx-btn:hover{background:#3a3f47}
.kx-btn.kx-primary{background:#23445a;border-color:#477b9c;color:#fff}
.kx-btn.kx-primary:hover{background:#2b5470}
.kx-btn.kx-engaged{background:#6a3a12;border-color:#ffb24c;color:#fff}
.kx-btn.kx-wide{width:100%}
.kx-btn.kx-big{min-height:28px;font-size:10px}
.kx-btn:disabled{opacity:.5;cursor:default}
.kx-grid2{display:grid;grid-template-columns:1fr 1fr;gap:4px}
.kx-sep{border-top:1px solid rgba(255,255,255,.07);margin:5px 0 4px}
.kx-sec#kxp-sl input[type=number]{width:78px}
.kx-key{min-width:44px;text-align:center;font:10px monospace;padding:1px 5px;min-height:18px}
.kx-key.kx-listen{background:#6a3a12;border-color:#ffb24c;color:#fff}
.kx-panel select{height:22px;padding:1px 4px;border:1px solid #575e68;border-radius:4px;background:#111318;color:#d9e6ee;
  font:11px Arial,Helvetica,sans-serif;max-width:150px;margin:0}
`;
        function injectStyle() {
            if (document.getElementById(STYLE_ID)) return;
            const s = document.createElement('style');
            s.id = STYLE_ID;
            s.textContent = CSS;
            (document.head || document.documentElement).appendChild(s);
        }

        function findBar() {
            return document.querySelector('.geofs-ui-bottom .geofs-ui-right') ||
                   document.querySelector('.geofs-ui-bottom');
        }

        // Bottom-bar button (sorted next to other buttons of the same style).
        function barButton(opt) {
            injectStyle();
            const btn = document.createElement('button');
            btn.id = opt.id;
            btn.type = 'button';
            btn.className = 'kx-barbtn';
            btn.dataset.kxOrder = String(opt.order);
            btn.title = opt.title;
            btn.innerHTML = opt.icon;
            btn.addEventListener('click', e => {
                e.preventDefault();
                e.stopPropagation();
                opt.onClick();
                btn.blur();
            });
            const t0 = Date.now();
            function mount() {
                const bar = findBar();
                if (!bar) {
                    if (!btn.isConnected && Date.now() - t0 > 10000) {
                        btn.classList.add('kx-float');
                        btn.style.right = (8 + Math.max(0, 4 - opt.order) * 40) + 'px';
                        document.body.appendChild(btn);
                    }
                    return;
                }
                btn.classList.remove('kx-float');
                btn.style.right = '';
                if (btn.parentElement === bar && orderOk(bar)) return;
                const next = [...bar.querySelectorAll(':scope > .kx-barbtn')]
                    .find(b => b !== btn && Number(b.dataset.kxOrder) > opt.order);
                if (next) bar.insertBefore(btn, next); else bar.appendChild(btn);
            }
            function orderOk(bar) {
                const list = [...bar.querySelectorAll(':scope > .kx-barbtn')].map(b => Number(b.dataset.kxOrder));
                return list.every((v, i) => i === 0 || list[i - 1] <= v);
            }
            mount();
            setInterval(mount, 1000);
            return btn;
        }

        // Alt+<code> hotkey, captured before GeoFS sees it.
        function hotkey(code, fn) {
            window.addEventListener('keydown', e => {
                if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.code !== code) return;
                e.preventDefault();
                e.stopImmediatePropagation();
                if (!e.repeat) fn();
            }, true);
        }

        const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

        // Last used panel on top (BTV and Fuel use the highest z-index too).
        function front(panel) {
            document.querySelectorAll('.kx-panel').forEach(p => { if (p !== panel) p.style.zIndex = ''; });
            panel.style.zIndex = '2147483647';
        }

        // Header drag; position saved in localStorage. Returns {place(anchorBtn)}.
        function draggable(panel, handle, storeKey) {
            panel.addEventListener('pointerdown', () => front(panel), true);
            let sx = 0, sy = 0, ox = 0, oy = 0, drag = false;
            function keepOnScreen() {
                const r = panel.getBoundingClientRect();
                panel.style.left = clamp(r.left, 0, Math.max(0, window.innerWidth - 80)) + 'px';
                panel.style.top = clamp(r.top, 0, Math.max(0, window.innerHeight - 40)) + 'px';
            }
            handle.addEventListener('pointerdown', e => {
                if (e.button !== 0 || e.target.closest('button,input,select')) return;
                drag = true;
                sx = e.clientX; sy = e.clientY;
                const r = panel.getBoundingClientRect();
                ox = r.left; oy = r.top;
                panel.style.bottom = 'auto'; panel.style.right = 'auto';
                handle.setPointerCapture(e.pointerId);
                e.preventDefault();
            });
            handle.addEventListener('pointermove', e => {
                if (!drag) return;
                panel.style.left = (ox + e.clientX - sx) + 'px';
                panel.style.top = (oy + e.clientY - sy) + 'px';
            });
            const end = e => {
                if (!drag) return;
                drag = false;
                try { handle.releasePointerCapture(e.pointerId); } catch (_) {}
                keepOnScreen();
                try { localStorage.setItem(storeKey, JSON.stringify([panel.style.left, panel.style.top])); } catch (_) {}
            };
            handle.addEventListener('pointerup', end);
            handle.addEventListener('pointercancel', end);
            // double-click on the header: back to the default spot above the bar button
            handle.addEventListener('dblclick', e => {
                if (e.target.closest('button,input,select')) return;
                try { localStorage.removeItem(storeKey); } catch (_) {}
                api.place(lastAnchor);
            });
            window.addEventListener('resize', () => { if (panel.classList.contains('kx-open')) keepOnScreen(); });
            // content can grow (e.g. extra options appear): keep the whole panel above the bottom edge
            try {
                new ResizeObserver(() => {
                    if (!panel.classList.contains('kx-open') || drag) return;
                    const r = panel.getBoundingClientRect();
                    const maxTop = Math.max(0, window.innerHeight - r.height - 50);
                    if (r.top > maxTop) panel.style.top = maxTop + 'px';
                }).observe(panel);
            } catch (_) {}
            let lastAnchor = null;
            const api = {
                place(anchor) {
                    front(panel);
                    lastAnchor = anchor || lastAnchor;
                    let saved = null;
                    try { saved = JSON.parse(localStorage.getItem(storeKey)); } catch (_) {}
                    if (Array.isArray(saved) && saved.length === 2) {
                        panel.style.left = saved[0]; panel.style.top = saved[1];
                        panel.style.bottom = 'auto';
                        keepOnScreen();
                        return;
                    }
                    const w = panel.offsetWidth || 300, h = panel.offsetHeight || 200;
                    const a = lastAnchor && lastAnchor.isConnected ? lastAnchor.getBoundingClientRect() : null;
                    const cx = a ? a.left + a.width / 2 : window.innerWidth / 2;
                    const top = a ? a.top - h - 10 : window.innerHeight - h - 60;
                    panel.style.left = clamp(cx - w / 2, 8, Math.max(8, window.innerWidth - w - 8)) + 'px';
                    panel.style.top = clamp(top, 8, Math.max(8, window.innerHeight - h - 8)) + 'px';
                    panel.style.bottom = 'auto';
                }
            };
            return api;
        }

        // Keys typed inside our UI must not fly the aircraft.
        function shield(el) {
            ['keydown', 'keyup', 'keypress'].forEach(t => el.addEventListener(t, e => {
                if (e.altKey && /^Key[GFWVL]$/.test(e.code)) return; // let our own Alt hotkeys through
                e.stopPropagation();
            }));
        }

        function blurOnChange(root) {
            root.addEventListener('change', e => {
                const t = e.target;
                if (t && (t.type === 'range' || t.type === 'checkbox' || t.tagName === 'SELECT')) t.blur();
            });
        }

        const ICONS = {
            // runway with edge lights
            lighting: `<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M24 6L4 60M40 6L60 60" stroke="#000" stroke-width="4" stroke-linecap="round"/><path d="M32 12v8M32 28v9M32 45v11" stroke="#000" stroke-width="4" stroke-linecap="round"/><g fill="#000"><circle cx="17" cy="14" r="3"/><circle cx="12" cy="29" r="3.5"/><circle cx="6.5" cy="45" r="4"/><circle cx="47" cy="14" r="3"/><circle cx="52" cy="29" r="3.5"/><circle cx="57.5" cy="45" r="4"/></g></svg>`,
        };

        return { injectStyle, barButton, hotkey, draggable, front, shield, blurOnChange, ICONS, clamp };
    })();


  // ---------------------------------------------------------------------
  //  Panel: Night ground | Airport lights
  // ---------------------------------------------------------------------
  const KXV = (() => {
    KX.injectStyle();
    const css = document.createElement('style');
    css.textContent = `
#kxv-panel .kxv-scroll{max-height:calc(100vh - 150px);overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:#575e68 transparent}
#kxv-panel .kxv-scroll::-webkit-scrollbar{width:6px}
#kxv-panel .kxv-scroll::-webkit-scrollbar-thumb{background:#575e68;border-radius:3px}
#kxv-panel .kxv-sub{margin:7px 0 2px;color:#8fb7d2;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase;
  border-bottom:1px solid rgba(255,255,255,.07);padding-bottom:2px}
#kxv-panel .kxv-sub:first-child{margin-top:0}
#kxv-panel .kx-row>label,#kxv-panel .kx-row>span.kx-l{min-width:0}
#kxv-panel .kxv-rng{display:flex;align-items:center;gap:5px;flex:0 0 118px}
#kxv-panel .kxv-rng .kx-val{min-width:36px}`;
    (document.head || document.documentElement).appendChild(css);
    const panel = document.createElement('div');
    panel.id = 'kxv-panel';
    panel.className = 'kx-panel';
    panel.innerHTML = `
<div class="kx-head" id="kxv-head">AIRPORT LIGHTING<span class="kx-sub">Alt+L</span><button class="kx-x" id="kxv-close" title="Close">×</button></div>
<div class="kx-body">
  <div class="kx-col" style="width:252px"><div class="kx-sec" id="kxv-ngsec"><h4>Night ground<input type="checkbox" class="kx-sw" id="kxv-ng-on" title="Night ground fix on/off" disabled></h4><div id="kxv-ng"><div class="kx-mut">waiting for GeoFS…</div></div></div></div>
  <div class="kx-col" style="width:300px"><div class="kx-sec"><h4>Airport lights</h4><div id="kxv-alf" class="kxv-scroll"><div class="kx-mut">starting…</div></div></div></div>
</div>`;
    document.body.appendChild(panel);
    KX.shield(panel);
    KX.blurOnChange(panel);
    const place = KX.draggable(panel, panel.querySelector('#kxv-head'), 'geofsAirportLightingPos');
    const openCbs = [];
    const btn = KX.barButton({ id: 'gal-barbtn', order: 5, title: 'Airport Lighting (Alt+L)', icon: KX.ICONS.lighting, onClick: () => setOpen() });
    function setOpen(force) {
      const open = force != null ? !!force : !panel.classList.contains('kx-open');
      if (open === panel.classList.contains('kx-open')) return;
      panel.classList.toggle('kx-open', open);
      btn.classList.toggle('kx-on', open);
      if (open) {
        openCbs.forEach(f => { try { f(); } catch (e) { console.warn('[Airport Lighting]', e); } });
        place.place(btn);
      }
    }
    KX.hotkey('KeyL', () => setOpen());
    panel.querySelector('#kxv-close').addEventListener('click', () => setOpen(false));
    return {
      host: id => {
        const el = document.getElementById(id);
        if (el && el.firstElementChild && el.firstElementChild.classList.contains('kx-mut') && !el.dataset.filled) { el.innerHTML = ''; el.dataset.filled = '1'; }
        return el;
      },
      isOpen: () => panel.classList.contains('kx-open'),
      onOpen: f => openCbs.push(f),
      setOpen,
      toggle: () => setOpen()
    };
  })();

  // =====================================================================
  //  NIGHT GROUND FIX
  // =====================================================================
  (function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // Settings
  // ---------------------------------------------------------------------------
  const CFG = {
    enabled: true,
    mode: 'night',                    // 'night' = only at night, 'always' = always
    hotkey: { alt: true, key: 't' },  // unused (settings panel: Alt+L)

    // Night detection
    sunElevationNight: -2,            // sun below this (degrees) = night
    lightNight: 0.5,                  // GeoFS sun-light colour below this = night

    // 1) Night ground brightness (GeoFS dims scene.light to ~0.125 and the
    //    globe only gets 0.3 ambient -> ground is almost black)
    night: {
      minLight: 0.16,                 // floor for the scene light colour (0.125 = GeoFS night)
      lightTint: [0.92, 0.96, 1.10],  // slightly cool moonlight tint
      ambient: 0.60,                  // globe.vertexShadowDarkness at night (GeoFS: 0.3)
      lambert: null,                  // globe.lambertDiffuseMultiplier at night (GeoFS: 10); null = leave
    },

    // Night visibility: the scene fades into darkness with distance.
    // Bright pixels (runway/taxi/city lights, glows) are kept.
    distanceDark: {
      enabled: true,
      startM: 150,                    // fully visible up to here
      endM: 2000,                     // maximum darkness from here
      strength: 0.85,                 // 0 = off, 1 = pitch black far away
      keepLightsAbove: 0.45,          // pixels brighter than this are not darkened
    },

    // Only brighten the ground near airports (seam fix + tile loading stay global)
    airportsOnly: true,
    airportRadiusKm: 6,               // full effect within this distance of an airport
    airportFadeKm: 4,                 // then fades out over this distance

    // Imagery: GeoFS uses contrast/saturation 1.25 -> harsher in the dark
    imagery: { contrast: 1.0, gamma: 1.0 },

    // 2) Tile seams
    seams: {
      patchLightsShader: true,        // smooth depth normals in the Lights Lite headlight shader
      showSkirts: true,
      baseColor: [0.05, 0.05, 0.06],
      hideGroundAtmosphereAtNight: true,
      disableHDRAtNight: true,
    },

    // 3) Tile loading / detail
    loading: {
      tileCacheSize: 1000,
      preloadAncestors: true,
      preloadSiblings: true,
      loadingDescendantLimit: 40,
      fogScreenSpaceErrorFactor: 0.5,
      maximumScreenSpaceError: null,  // e.g. 1.5 for sharper tiles; null = leave
      maxRequestsPerServer: 24,
    },
  };

  // ---------------------------------------------------------------------------
  // Saved settings (only what the panel changes)
  // ---------------------------------------------------------------------------
  const NG_KEY = 'kxNightGround';
  const NG_PATHS = ['enabled', 'mode', 'airportsOnly', 'airportRadiusKm', 'night.minLight', 'night.ambient',
    'distanceDark.enabled', 'distanceDark.strength', 'distanceDark.endM', 'seams.patchLightsShader'];
  const ngGet = p => p.split('.').reduce((o, k) => o && o[k], CFG);
  const ngSet = (p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((o, k) => o[k], CFG)[last] = v; };
  try {
    const s = JSON.parse(localStorage.getItem(NG_KEY) || 'null');
    if (s) for (const p of NG_PATHS) if (p in s && typeof s[p] === typeof ngGet(p)) ngSet(p, s[p]);
  } catch (e) {}
  function ngSave() {
    const o = {};
    for (const p of NG_PATHS) o[p] = ngGet(p);
    try { localStorage.setItem(NG_KEY, JSON.stringify(o)); } catch (e) {}
  }

  const LOG = '[NightGroundFix]';
  const IMG_PROPS = ['brightness', 'contrast', 'gamma', 'saturation', 'hue'];
  const originals = new Map();

  let viewer = null;
  let night = false;

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------
  function override(obj, key, value, id) {
    if (!obj || !(key in obj)) return;
    const k = id + '#' + key;
    if (!originals.has(k)) originals.set(k, { obj, key, value: obj[key] });
    try { if (obj[key] !== value) obj[key] = value; } catch (e) {}
  }

  function restore(id) {
    for (const [k, o] of originals) {
      if (!k.startsWith(id + '#')) continue;
      try { o.obj[o.key] = o.value; } catch (e) {}
      originals.delete(k);
    }
  }

  const active = () => CFG.enabled && (CFG.mode === 'always' || night);

  // ---------------------------------------------------------------------------
  // Airport proximity -> 0..1 factor for the night brightening
  // ---------------------------------------------------------------------------
  let airports = [];          // [{lat, lon}]
  let airportScanAt = 0;
  let airportFactor = 1;
  let nearestAirportKm = null;

  function toLatLon(v) {
    if (!v) return null;
    if (Array.isArray(v) && typeof v[0] === 'number' && typeof v[1] === 'number') return { lat: v[0], lon: v[1] };
    if (typeof v === 'object') {
      const lat = v.lat ?? v.latitude ?? (Array.isArray(v.location) ? v.location[0] : undefined);
      const lon = v.lon ?? v.lng ?? v.longitude ?? (Array.isArray(v.location) ? v.location[1] : undefined);
      if (typeof lat === 'number' && typeof lon === 'number') return { lat, lon };
    }
    return null;
  }

  function scanAirports() {
    const g = window.geofs || {};
    const sources = [g.mainAirportList, g.majorAirportList, g.airportList,
      g.runways && g.runways.nearRunways, g.runways && g.runways.runways];
    const out = [];
    for (const src of sources) {
      if (!src || typeof src !== 'object') continue;
      for (const k in src) {
        const p = toLatLon(src[k]);
        if (p && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180) out.push(p);
      }
    }
    if (out.length) airports = out;
    airportScanAt = Date.now();
  }

  function aircraftLatLon() {
    try {
      const lla = window.geofs.aircraft.instance.llaLocation;
      if (lla && typeof lla[0] === 'number') return { lat: lla[0], lon: lla[1] };
    } catch (e) {}
    try {
      const c = window.Cesium.Cartographic.fromCartesian(viewer.scene.camera.positionWC);
      return { lat: c.latitude * 180 / Math.PI, lon: c.longitude * 180 / Math.PI };
    } catch (e) {}
    return null;
  }

  function updateAirportFactor() {
    if (!CFG.airportsOnly) { airportFactor = 1; nearestAirportKm = null; return; }
    // nearRunways changes as you fly, so rescan regularly
    if (Date.now() - airportScanAt > (airports.length ? 15000 : 3000)) scanAirports();
    if (!airports.length) { airportFactor = 1; nearestAirportKm = null; return; } // no data -> don't break the fix
    const me = aircraftLatLon();
    if (!me) return;
    const cosLat = Math.cos(me.lat * Math.PI / 180);
    let best = Infinity;
    for (const a of airports) {
      const dLat = a.lat - me.lat;
      let dLon = a.lon - me.lon;
      if (dLon > 180) dLon -= 360; else if (dLon < -180) dLon += 360;
      const d2 = dLat * dLat + (dLon * cosLat) * (dLon * cosLat);
      if (d2 < best) best = d2;
    }
    nearestAirportKm = Math.sqrt(best) * 111.2;
    const t = (nearestAirportKm - CFG.airportRadiusKm) / Math.max(0.1, CFG.airportFadeKm);
    const target = 1 - Math.max(0, Math.min(1, t));
    airportFactor += (target - airportFactor) * 0.35; // smooth, no sudden jumps
    if (Math.abs(target - airportFactor) < 0.01) airportFactor = target;
  }

  // Night brightening strength (0 = GeoFS default, 1 = full fix)
  const brighten = () => (active() ? airportFactor : 0);
  const mix = (a, b, f) => a + (b - a) * f;

  // ---------------------------------------------------------------------------
  // Imagery layers: intercept GeoFS values
  // ---------------------------------------------------------------------------
  function effective(prop, wanted) {
    const w = wanted[prop];
    const f = brighten();
    if (f <= 0 || typeof w !== 'number') return w;
    if (prop === 'contrast') return mix(w, CFG.imagery.contrast, f);
    if (prop === 'gamma') return mix(w, CFG.imagery.gamma, f);
    return w;
  }

  function hookLayer(layer) {
    if (!layer || layer.__gnfWanted) return;
    const wanted = {};
    for (const p of IMG_PROPS) {
      wanted[p] = layer[p];
      try {
        Object.defineProperty(layer, p, {
          configurable: true, enumerable: true,
          get() { return effective(p, wanted); },
          set(v) { wanted[p] = v; },
        });
      } catch (e) {}
    }
    layer.__gnfWanted = wanted;
  }

  function hookAllLayers() {
    const layers = viewer.imageryLayers;
    for (let i = 0; i < layers.length; i++) hookLayer(layers.get(i));
  }

  // ---------------------------------------------------------------------------
  // Scene light: GeoFS sets a dim colour at night; we keep its value and
  // apply a floor on top (restored exactly when toggled off / daytime)
  // ---------------------------------------------------------------------------
  let ourLightColor = null;
  let geofsLightColor = null;

  function readGeofsLight() {
    const light = viewer.scene.light;
    if (!light || !light.color) return null;
    if (light.color !== ourLightColor) geofsLightColor = light.color.clone ? light.color.clone() : light.color;
    return geofsLightColor;
  }

  function applyLight() {
    const light = viewer.scene.light;
    const base = readGeofsLight();
    if (!light || !base) return;
    const f = brighten();
    if (f <= 0) {
      if (light.color === ourLightColor) light.color = geofsLightColor;
      ourLightColor = null;
      return;
    }
    const m = CFG.night.minLight, t = CFG.night.lightTint;
    const c = new window.Cesium.Color(
      mix(base.red, Math.max(base.red, m * t[0]), f),
      mix(base.green, Math.max(base.green, m * t[1]), f),
      mix(base.blue, Math.max(base.blue, m * t[2]), f),
      1
    );
    if (!ourLightColor || !window.Cesium.Color.equals(c, ourLightColor)) {
      ourLightColor = c;
      light.color = c;
    } else if (light.color !== ourLightColor) {
      light.color = ourLightColor;
    }
  }

  // ---------------------------------------------------------------------------
  // Night detection
  // ---------------------------------------------------------------------------
  function sunElevationDeg() {
    try {
      const C = window.Cesium;
      const time = viewer.clock.currentTime;
      let sun = C.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time, new C.Cartesian3());
      const m = C.Transforms.computeIcrfToFixedMatrix(time, new C.Matrix3()) ||
                C.Transforms.computeTemeToPseudoFixedMatrix(time, new C.Matrix3());
      sun = C.Matrix3.multiplyByVector(m, sun, sun);
      const cam = viewer.scene.camera.positionWC;
      const up = C.Ellipsoid.WGS84.geodeticSurfaceNormal(cam, new C.Cartesian3());
      const dir = C.Cartesian3.normalize(C.Cartesian3.subtract(sun, cam, new C.Cartesian3()), new C.Cartesian3());
      const d = Math.max(-1, Math.min(1, C.Cartesian3.dot(up, dir)));
      return 90 - Math.acos(d) * 180 / Math.PI;
    } catch (e) { return null; }
  }

  function detectNight() {
    const base = readGeofsLight();
    if (base && Math.max(base.red, base.green, base.blue) < CFG.lightNight) return true;
    const el = sunElevationDeg();
    return el !== null && el < CFG.sunElevationNight;
  }

  // ---------------------------------------------------------------------------
  // Lights Lite headlight shader: its normals come from the depth buffer, and
  // the tiny depth steps at terrain tile edges turn into dotted seam lines.
  // Replacement: pick the cleanest of the 4 one-sided normals and snap
  // near-level ground to the local up vector.
  // ---------------------------------------------------------------------------
  const NORMAL_SIG = 'vec3 normalAt(vec2 uv, vec3 p) {';
  const NORMAL_NEW = `vec3 normalAt(vec2 uv, vec3 p) {
      vec2 px = 1.0 / czm_viewport.zw;
      vec4 r = surfaceAt(uv + vec2(px.x, 0.0));
      vec4 l = surfaceAt(uv - vec2(px.x, 0.0));
      vec4 t = surfaceAt(uv + vec2(0.0, px.y));
      vec4 b = surfaceAt(uv - vec2(0.0, px.y));
      vec3 dx1 = r.xyz - p;
      vec3 dx2 = p - l.xyz;
      vec3 dy1 = t.xyz - p;
      vec3 dy2 = p - b.xyz;
      vec3 wp = (czm_inverseView * vec4(p, 1.0)).xyz;
      vec3 up = normalize(czm_viewRotation * normalize(wp));
      vec3 best = vec3(0.0);
      float bestScore = -2.0;
      for (int i = 0; i < 4; i++) {
        bool useX1 = (i == 0 || i == 2);
        bool useY1 = (i < 2);
        if ((useX1 ? r.w : l.w) < 0.5 || (useY1 ? t.w : b.w) < 0.5) continue;
        vec3 c = cross(useX1 ? dx1 : dx2, useY1 ? dy1 : dy2);
        float len = length(c);
        if (len < 1e-8) continue;
        c /= len;
        if (dot(c, -p) < 0.0) c = -c;
        float s = dot(c, up);
        if (s > bestScore) { bestScore = s; best = c; }
      }
      if (bestScore < -1.5) return -normalize(p);
      return normalize(mix(best, up, smoothstep(0.75, 0.97, bestScore)));
    }`;

  function findFunctionEnd(src, start) {
    let depth = 0;
    for (let i = src.indexOf('{', start); i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) return i + 1;
    }
    return -1;
  }

  function reloadStage(stage) {
    // Toggling enabled makes Cesium release and rebuild the draw command
    stage.enabled = false;
    requestAnimationFrame(() => requestAnimationFrame(() => { stage.enabled = true; }));
  }

  function patchLightsShader() {
    let pps;
    try { pps = viewer.scene.postProcessStages; } catch (e) { return; }
    const want = CFG.enabled && CFG.seams.patchLightsShader;
    for (let i = 0; i < pps.length; i++) {
      const st = pps.get(i);
      const src = st && st._fragmentShader;
      if (typeof src !== 'string') continue;
      if (!st.__gnfOrig) {
        if (src.indexOf(NORMAL_SIG) === -1 || src.indexOf('surfaceAt(') === -1) continue;
        st.__gnfOrig = src;
        const start = src.indexOf(NORMAL_SIG);
        const end = findFunctionEnd(src, start);
        if (end < 0) continue;
        st.__gnfPatched = src.slice(0, start) + NORMAL_NEW + src.slice(end);
      }
      const target = want ? st.__gnfPatched : st.__gnfOrig;
      if (st._fragmentShader !== target) {
        st._fragmentShader = target;
        reloadStage(st);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Distance darkness (post-process): fades the scene to black with distance
  // ---------------------------------------------------------------------------
  const DARK_FS = `
    uniform sampler2D colorTexture;
    uniform sampler2D depthTexture;
    uniform float u_strength;
    uniform float u_start;
    uniform float u_end;
    uniform float u_keep;
    uniform float u_logDepth;
    in vec2 v_textureCoordinates;

    float sceneDistance(vec2 uv) {
      float raw = czm_unpackDepth(texture(depthTexture, uv));
      if (raw >= 0.9999999) return -1.0;
      if (u_logDepth > 0.5) {
        vec4 n = czm_inverseProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
        vec3 r = normalize(n.xyz / n.w);
        float zLin = pow(2.0, raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
        return length(r * (zLin / max(-r.z, 1e-4)));
      }
      float d = czm_readDepth(depthTexture, uv);
      vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, d);
      return length(e.xyz / e.w);
    }

    void main() {
      vec4 col = texture(colorTexture, v_textureCoordinates);
      out_FragColor = col;
      if (u_strength <= 0.0) return;
      float dist = sceneDistance(v_textureCoordinates);
      if (dist < 0.0) return;                       // sky
      float k = smoothstep(u_start, u_end, dist) * u_strength;
      float lum = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
      k *= 1.0 - smoothstep(u_keep * 0.7, u_keep, lum); // keep lights
      out_FragColor = vec4(col.rgb * (1.0 - k), col.a);
    }`;

  let darkStage = null;

  function updateDarkStage() {
    const D = CFG.distanceDark;
    const want = CFG.enabled && D.enabled;
    const pps = viewer.scene.postProcessStages;
    if (!want) {
      if (darkStage) darkStage.enabled = false;
      return;
    }
    if (!darkStage || darkStage.isDestroyed && darkStage.isDestroyed()) {
      darkStage = pps.add(new window.Cesium.PostProcessStage({
        name: 'gnf_distance_dark',
        fragmentShader: DARK_FS,
        uniforms: {
          u_strength: () => brighten() * CFG.distanceDark.strength,
          u_start: () => CFG.distanceDark.startM,
          u_end: () => Math.max(CFG.distanceDark.endM, CFG.distanceDark.startM + 1),
          u_keep: () => CFG.distanceDark.keepLightsAbove,
          u_logDepth: () => (viewer.scene.logarithmicDepthBuffer ? 1.0 : 0.0),
        },
      }));
    }
    darkStage.enabled = brighten() > 0.001;
  }

  // ---------------------------------------------------------------------------
  // Globe / scene settings
  // ---------------------------------------------------------------------------
  function applyGlobe() {
    const s = viewer.scene, g = s.globe;
    if (!CFG.enabled) { restore('load'); restore('seam'); restore('night'); return; }

    const L = CFG.loading;
    override(g, 'tileCacheSize', L.tileCacheSize, 'load');
    override(g, 'preloadAncestors', L.preloadAncestors, 'load');
    override(g, 'preloadSiblings', L.preloadSiblings, 'load');
    override(g, 'loadingDescendantLimit', L.loadingDescendantLimit, 'load');
    if (s.fog) override(s.fog, 'screenSpaceErrorFactor', L.fogScreenSpaceErrorFactor, 'load');
    if (L.maximumScreenSpaceError != null) override(g, 'maximumScreenSpaceError', L.maximumScreenSpaceError, 'load');
    try {
      const RS = window.Cesium.RequestScheduler;
      if (RS && L.maxRequestsPerServer) override(RS, 'maximumRequestsPerServer', L.maxRequestsPerServer, 'load');
    } catch (e) {}

    override(g, 'showSkirts', CFG.seams.showSkirts, 'seam');

    if (active()) {
      const S = CFG.seams, N = CFG.night;
      if (S.baseColor) {
        const c = new window.Cesium.Color(S.baseColor[0], S.baseColor[1], S.baseColor[2], 1);
        if (!g.baseColor || !window.Cesium.Color.equals(g.baseColor, c)) override(g, 'baseColor', c, 'night');
      }
      if (S.hideGroundAtmosphereAtNight) override(g, 'showGroundAtmosphere', false, 'night');
      if (S.disableHDRAtNight) override(s, 'highDynamicRange', false, 'night');
      const f = brighten();
      const orig = (key) => {
        const o = originals.get('night#' + key);
        return o ? o.value : g[key];
      };
      if (N.ambient != null) override(g, 'vertexShadowDarkness', mix(orig('vertexShadowDarkness'), N.ambient, f), 'night');
      if (N.lambert != null) override(g, 'lambertDiffuseMultiplier', mix(orig('lambertDiffuseMultiplier'), N.lambert, f), 'night');
    } else {
      restore('night');
    }
  }

  // ---------------------------------------------------------------------------
  // Main loop
  // ---------------------------------------------------------------------------
  function tick() {
    try {
      hookAllLayers();
      const was = night;
      night = detectNight();
      if (was !== night) console.log(LOG, night ? 'night - fix active' : 'day - fix idle');
      updateAirportFactor();
      applyLight();
      applyGlobe();
      patchLightsShader();
      updateDarkStage();
      if (viewer.scene.requestRender) viewer.scene.requestRender();
    } catch (e) {
      console.warn(LOG, e);
    }
  }

  // ---------------------------------------------------------------------------
  // Toast + hotkey
  // ---------------------------------------------------------------------------
  function toast(text) {
    let el = document.getElementById('gnf-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'gnf-toast';
      el.style.cssText = 'position:fixed;top:70px;left:50%;transform:translateX(-50%);z-index:99999;' +
        'background:rgba(0,0,0,.8);color:#fff;font:13px sans-serif;padding:6px 12px;border-radius:6px;' +
        'pointer-events:none;transition:opacity .3s';
      document.body.appendChild(el);
    }
    el.textContent = text;
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.style.opacity = '0'; }, 1500);
  }

  function toggle() {
    CFG.enabled = !CFG.enabled;
    ngSave();
    tick();
    try { ngUI.sync(); } catch (e) {}
    toast('Night Ground Fix: ' + (CFG.enabled ? 'ON' : 'OFF') + (CFG.enabled && !night && CFG.mode === 'night' ? ' (idle - daytime)' : ''));
    return CFG.enabled;
  }


  // ---------------------------------------------------------------------------
  // Diagnostics: gfsNightFix.report()
  // ---------------------------------------------------------------------------
  function report() {
    const s = viewer.scene, g = s.globe;
    const lc = s.light && s.light.color;
    console.log(LOG, {
      enabled: CFG.enabled, night, sunElevation: sunElevationDeg(),
      airportsOnly: CFG.airportsOnly, airportsKnown: airports.length,
      nearestAirportKm: nearestAirportKm && +nearestAirportKm.toFixed(2),
      brightenFactor: +brighten().toFixed(2),
      lightNow: lc && [lc.red, lc.green, lc.blue],
      lightGeoFS: geofsLightColor && [geofsLightColor.red, geofsLightColor.green, geofsLightColor.blue],
      ambient: g.vertexShadowDarkness, lambert: g.lambertDiffuseMultiplier,
      enableLighting: g.enableLighting, showGroundAtmosphere: g.showGroundAtmosphere,
      showSkirts: g.showSkirts, sse: g.maximumScreenSpaceError, tileCacheSize: g.tileCacheSize,
      fogSSEFactor: s.fog && s.fog.screenSpaceErrorFactor, hdr: s.highDynamicRange,
      lightsShaderPatched: (() => {
        for (let i = 0; i < s.postProcessStages.length; i++) {
          const st = s.postProcessStages.get(i);
          if (st.__gnfOrig) return st._fragmentShader === st.__gnfPatched;
        }
        return 'Lights Lite shader not found';
      })(),
    });
  }

  // ---------------------------------------------------------------------------
  // Panel (Night ground column)
  // ---------------------------------------------------------------------------
  const ngUI = (() => {
    const host = KXV.host('kxv-ng');
    const sec = document.getElementById('kxv-ngsec');
    const on = document.getElementById('kxv-ng-on');
    host.innerHTML = `
<div class="kx-row"><span class="kx-l">Active</span><select id="kxv-ng-mode"><option value="night">at night</option><option value="always">always</option></select></div>
<div class="kxv-sub">Ground</div>
<div class="kx-row"><span class="kx-l">Ground light</span><span class="kxv-rng"><input type="range" id="kxv-ng-light" min="0.12" max="0.40" step="0.01"><span class="kx-val" id="kxv-ng-light-v"></span></span></div>
<div class="kx-row"><span class="kx-l">Shadow fill</span><span class="kxv-rng"><input type="range" id="kxv-ng-amb" min="0.3" max="1" step="0.05"><span class="kx-val" id="kxv-ng-amb-v"></span></span></div>
<div class="kx-row"><label for="kxv-ng-apt">Only near airports</label><input type="checkbox" class="kx-sw" id="kxv-ng-apt"></div>
<div class="kx-row"><span class="kx-l">Airport radius</span><span class="kxv-rng"><input type="range" id="kxv-ng-rad" min="1" max="20" step="0.5"><span class="kx-val" id="kxv-ng-rad-v"></span></span></div>
<div class="kxv-sub">Darkness with distance</div>
<div class="kx-row"><label for="kxv-ng-dd">Fade far ground to dark</label><input type="checkbox" class="kx-sw" id="kxv-ng-dd"></div>
<div class="kx-row"><span class="kx-l">Strength</span><span class="kxv-rng"><input type="range" id="kxv-ng-dds" min="0" max="1" step="0.05"><span class="kx-val" id="kxv-ng-dds-v"></span></span></div>
<div class="kx-row"><span class="kx-l">Fully dark at</span><span class="kxv-rng"><input type="range" id="kxv-ng-dde" min="500" max="8000" step="100"><span class="kx-val" id="kxv-ng-dde-v"></span></span></div>
<div class="kxv-sub">Headlights (Lights Lite)</div>
<div class="kx-row"><label for="kxv-ng-seam" title="Smooths the ground normals in the headlight shader, so tile edges don't show as dotted lines">No tile-seam lines</label><input type="checkbox" class="kx-sw" id="kxv-ng-seam"></div>
<div class="kx-readout" id="kxv-ng-status"></div>
<div class="kx-mut" style="margin-top:3px">Lights the ground softly at night (like moonlight) instead of pitch black, and keeps terrain tiles loading at full detail.</div>`;
    const $ = id => document.getElementById(id);
    const sliders = [
      ['kxv-ng-light', 'night.minLight', v => v.toFixed(2)],
      ['kxv-ng-amb', 'night.ambient', v => v.toFixed(2)],
      ['kxv-ng-rad', 'airportRadiusKm', v => v.toFixed(1) + ' km'],
      ['kxv-ng-dds', 'distanceDark.strength', v => Math.round(v * 100) + '%'],
      ['kxv-ng-dde', 'distanceDark.endM', v => (v / 1000).toFixed(1) + ' km'],
    ];
    const switches = [['kxv-ng-apt', 'airportsOnly'], ['kxv-ng-dd', 'distanceDark.enabled'], ['kxv-ng-seam', 'seams.patchLightsShader']];
    function sync() {
      on.disabled = false;
      on.checked = !!CFG.enabled;
      sec.classList.toggle('kx-off', !CFG.enabled);
      $('kxv-ng-mode').value = CFG.mode;
      for (const [id, p, fmt] of sliders) { $(id).value = ngGet(p); $(id + '-v').textContent = fmt(+ngGet(p)); }
      for (const [id, p] of switches) $(id).checked = !!ngGet(p);
      $('kxv-ng-rad').disabled = !CFG.airportsOnly;
      $('kxv-ng-dds').disabled = $('kxv-ng-dde').disabled = !CFG.distanceDark.enabled;
      status();
    }
    function changed() { ngSave(); if (viewer) tick(); sync(); }
    on.addEventListener('change', () => { CFG.enabled = on.checked; changed(); });
    $('kxv-ng-mode').addEventListener('change', e => { CFG.mode = e.target.value; changed(); });
    for (const [id, p, fmt] of sliders) {
      $(id).addEventListener('input', e => { ngSet(p, +e.target.value); $(id + '-v').textContent = fmt(+e.target.value); if (viewer) tick(); });
      $(id).addEventListener('change', () => changed());
    }
    for (const [id, p] of switches) $(id).addEventListener('change', e => { ngSet(p, e.target.checked); changed(); });
    function status() {
      const el = $('kxv-ng-status');
      if (!viewer) { el.textContent = 'waiting for GeoFS…'; return; }
      if (!CFG.enabled) { el.textContent = 'off'; return; }
      const f = brighten();
      const when = night ? 'night' : 'day';
      let t = active() ? `${when} · effect ${Math.round(f * 100)}%` : `${when} · idle until night`;
      if (CFG.airportsOnly && nearestAirportKm != null) t += `\nnearest airport ${nearestAirportKm.toFixed(1)} km`;
      el.style.whiteSpace = 'pre-line';
      el.textContent = t;
    }
    KXV.onOpen(sync);
    setInterval(() => { if (KXV.isOpen()) status(); }, 1000);
    sync();
    return { sync };
  })();

  window.gfsNightFix = { CFG, report, tick, toggle };

  // ---------------------------------------------------------------------------
  // Boot
  // ---------------------------------------------------------------------------
  const boot = setInterval(() => {
    const v = window.geofs && window.geofs.api && window.geofs.api.viewer;
    if (!v || !v.scene || !v.scene.globe || !window.Cesium) return;
    clearInterval(boot);
    viewer = v;
    viewer.imageryLayers.layerAdded.addEventListener((layer) => { hookLayer(layer); tick(); });
    // Safety net: if our distance-darkness shader fails, drop it and keep rendering
    try {
      viewer.scene.renderError.addEventListener((scene, err) => {
        if (!darkStage) return;
        console.warn(LOG, 'render error - disabling distance darkness', err);
        CFG.distanceDark.enabled = false;
        try { ngUI.sync(); } catch (e) {}
        try { viewer.scene.postProcessStages.remove(darkStage); } catch (e) {}
        darkStage = null;
        try { viewer.useDefaultRenderLoop = true; } catch (e) {}
      });
    } catch (e) {}
    tick();
    ngUI.sync();
    setInterval(tick, 1000);
    console.log(LOG, 'loaded - settings: Alt+L, gfsNightFix.report() for diagnostics');
  }, 500);
  })();


  // =====================================================================
  //  AIRPORT LIGHTS FIX
  // =====================================================================
  (function () {
  'use strict';

  // ===========================================================================
  // Defaults (changed settings are stored in localStorage; ALT+L opens the panel)
  // ===========================================================================
  const DEFAULTS = {
    taxi: {
      enabled: true,

      centerStraight: 15,     // m between green centerline lights on straight parts (ICAO)
      centerCurve: 7.5,       // m in curves (ICAO)
      curveRadius: 400,       // m. Tighter than this counts as a curve
      maxGap: 32,             // m. Bigger gap = new taxiway piece
      maxTurnDeg: 85,
      smoothing: 0.5,

      edges: 'on',            // blue edge lights: 'on' | 'dim' | 'off'
      edgeSpacing: 7.5,       // m (GeoFS: 15)
      edgeMaxHalfWidth: 25,   // m. Edges further out are pulled in
      edgeOutlier: 60,        // m. Further = data error, dropped
      noEdgesOnRunway: true,  // no blue lights on runways
      runwayMargin: 10,       // m around the runway
      noEdgesOnApron: true,   // no blue lights on aprons / inside other taxiways
      apronHalfWidth: 30,     // m. Wider rows are treated as apron

      greenBrightness: 0.75,
      blueBrightness: 0.5,
      dimFactor: 0.4,         // blue brightness factor when edges = 'dim'
      size: 0.6,              // m (perspective mode)
      nearDist: 5, nearScale: 0.07, farDist: 1500, farScale: 0.012, // pixel mode
      maxDistance: 6000,

      heightMode: 'sample',   // 'sample' | 'clamp'
      heightOffset: 0.15,

      // Far away (perspective mode): crisp pixel dots, a bit brighter than close by (like the runway)
      farEnabled: true,
      farSwitch: 400,       // m. Around this distance the crisp far lights take over
      farBand: 300,         // m. Width of the smooth cross-fade
      farNearPx: 4,         // px at the switch distance
      farFarPx: 2,          // px at farModeDist
      farModeDist: 6000,
      farSize: 1,           // multiplier (panel: "Visibility far away")
      farBoost: 1.25,       // far lights are this much brighter
    },

    runway: {
      enabled: true,

      centerSpacing: 15,
      edgeSpacing: 10,
      edgeOutset: 0,
      colorCoding: true,
      thresholdSpacing: 3,
      wingBars: true,

      tdz: true, tdzLength: 900, tdzSpacing: 30, tdzInner: 9, tdzLights: 4,
      approach: true, approachLength: 900, approachSpacing: 30, approachCat2: true,

      papi: true,
      papiDistance: 350,
      papiEdgeGap: 15,
      papiSpacing: 9,
      papiAngles: [3.5, 3.17, 2.83, 2.5],
      papiHeight: 1,
      papiNearScale: 0.13, papiFarScale: 0.045, papiFarDist: 4000,

      heightMode: 'sample',
      heightOffset: 0.2,

      brightness: 0.9,
      size: 1.2,              // m (perspective mode)
      nearDist: 5, nearScale: 0.08, farDist: 4000, farScale: 0.018, // pixel mode
      maxDistance: 30000,
      roleScale:      { edge: 1.15, center: 0.7, tdz: 0.7, threshold: 1.2, approach: 1.1 },

      // Far away (perspective mode): crisp pixel-sized dots instead of tiny metre-sized glows
      farEnabled: true,
      farSwitch: 1500,      // m. Around this distance the crisp far lights take over
      farBand: 1000,        // m. Width of the smooth cross-fade (1000..2000 m)
      focusActive: true,    // only the runway you line up with (and its parallels) gets the bright far lights,
                            // approach lights, TDZ, PAPI and colour coding; other runways stay calm
      cautionZone: true,    // yellow edge lights on the last 600 m
      farNearPx: 8,         // px at the switch distance
      farFarPx: 2,          // px at farModeDist
      farEdgeEvery: 3,      // far away only every n-th edge light (close spacing merges into a bar)
      farSideBrightness: 0.4, // far lights of runways you are NOT lined up with
      farModeDist: 15000,
      farSize: 1,           // multiplier (panel: "Runway visibility far away")
      farEyeOffset: 3,      // m towards the camera, keeps far lights from sinking into terrain
      roleBrightness: { edge: 1.0,  center: 0.6, tdz: 0.6, threshold: 1.0, approach: 1.0 },
    },

    // Perspective: size in metres (near = big, far = small) with a minimum size far away
    perspective: {
      enabled: true,
      nearDist: 10, nearValue: 0.5,          // closer than this: half size (no huge blobs under the nose)
      taxiFarDist: 3000, taxiBoost: 4,       // far lights get up to this factor so they stay visible
      runwayFarDist: 20000, runwayBoost: 12,
    },

    // Dusk / dawn fade based on the sun elevation at the camera
    fade: {
      enabled: true,
      sunOff: 2,     // sun above this (degrees) = lights off
      sunFull: -5,   // sun below this = lights fully on
    },

    // OpenStreetMap: exact positions for runways and taxiways (falls back to GeoFS data)
    osm: {
      enabled: true,
      taxiways: true,
      runways: true,
      taxiwayWidth: 23,     // m, when OSM has no width tag
      edgeOffset: 1.5,      // m outside the pavement edge
      taxilaneEdges: false, // taxilanes (apron lanes) get green only
      cacheDays: 14,
    },

    uniform: true,
    scaleJitter: 0.1,
    debug: false,
  };

  const STORE_KEY = 'airportLightsFix.v3';
  const clone = o => JSON.parse(JSON.stringify(o));

  function deepMerge(t, s) {
    for (const k in s) {
      if (s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]) && t[k] && typeof t[k] === 'object') deepMerge(t[k], s[k]);
      else if (k in t || typeof t !== 'object') t[k] = s[k];
      else t[k] = s[k];
    }
    return t;
  }

  const CONFIG = clone(DEFAULTS);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (saved) {
      // settings saved by older versions: keep the user's choices, but take over new defaults
      if (!saved._v || saved._v < 35) { if (saved.runway) { delete saved.runway.farSwitch; delete saved.runway.farBand; } }
      if ((!saved._v || saved._v < 37) && saved.taxi) {   // taxiway crisp lights: twice the reach
        saved.taxi.maxDistance = Math.min(12000, (saved.taxi.maxDistance || 3000) * 2);
        saved.taxi.farModeDist = Math.min(12000, (saved.taxi.farModeDist || 3000) * 2);
      }
      if (!saved._v || saved._v < 36) { if (saved.runway) { delete saved.runway.farFarPx; delete saved.runway.farNearPx; } }
      deepMerge(CONFIG, saved);
    }
  } catch (e) { /* no storage */ }
  CONFIG._v = 37;
  const save = () => { try { localStorage.setItem(STORE_KEY, JSON.stringify(CONFIG)); } catch (e) { /* ignore */ } };

  const log = (...a) => console.log('[AirportLightsFix]', ...a);
  const dbg = (...a) => CONFIG.debug && log(...a);

  // ===========================================================================
  // Shared helpers
  // ===========================================================================
  const EARTH_R = 6378137, DEG = Math.PI / 180;

  function makeProj(lat0, lon0) {
    const cos0 = Math.cos(lat0 * DEG);
    return {
      fwd: (lat, lon) => [(lon - lon0) * DEG * EARTH_R * cos0, (lat - lat0) * DEG * EARTH_R],
      inv: (x, y) => [lat0 + y / (DEG * EARTH_R), lon0 + x / (DEG * EARTH_R * cos0)],
    };
  }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lerp = (a, b, t) => (a == null || b == null) ? (a ?? b) : a + (b - a) * t;
  const clamp01 = v => Math.max(0, Math.min(1, v));

  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    return { x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), h: lerp(p1.h, p2.h, t) };
  }

  const rot = () => CONFIG.uniform ? 0 : Math.random() * Math.PI * 2;
  const jit = () => CONFIG.uniform ? 1 : 1 + (Math.random() * 2 - 1) * CONFIG.scaleJitter;

  async function sampleHeights(points) {
    const viewer = geofs.api.viewer;
    const provider = viewer.terrainProvider || viewer.scene.globe.terrainProvider;
    if (!provider || (Cesium.EllipsoidTerrainProvider && provider instanceof Cesium.EllipsoidTerrainProvider)) return false;
    const cartos = points.map(p => Cesium.Cartographic.fromDegrees(p.lon, p.lat));
    const allOk = () => cartos.every(c => Number.isFinite(c.height));
    let ok = false;
    try { await Cesium.sampleTerrainMostDetailed(provider, cartos); ok = allOk(); } catch (e) { dbg('mostDetailed failed', e); }
    if (!ok) {
      for (const lvl of [15, 14, 13, 12]) {
        cartos.forEach(c => { c.height = undefined; });
        try { await Cesium.sampleTerrain(provider, lvl, cartos); if (allOk()) { ok = true; break; } } catch (e) { /* next */ }
      }
    }
    if (!ok) return false;
    points.forEach((p, i) => { p.h = cartos[i].height; });
    return true;
  }

  function newCollection() {
    const scene = geofs.api.viewer.scene;
    return scene.primitives.add(new Cesium.BillboardCollection({ scene, blendOption: Cesium.BlendOption.OPAQUE_AND_TRANSLUCENT }));
  }
  function removePrimitive(p) {
    if (p && !p.isDestroyed()) try { geofs.api.viewer.scene.primitives.remove(p); } catch (e) { /* gone */ }
  }
  function positionOpts(p, mode, offset) {
    const HR = Cesium.HeightReference;
    return mode === 'sample' && Number.isFinite(p.h)
      ? { position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, p.h + offset), heightReference: HR.NONE }
      : { position: Cesium.Cartesian3.fromDegrees(p.lon, p.lat, offset), heightReference: HR.RELATIVE_TO_TERRAIN ?? HR.RELATIVE_TO_GROUND };
  }

  // Common billboard options + base scale. kind: 'taxi' | 'runway'
  function lightOpts(c, kind) {
    const P = CONFIG.perspective;
    const o = {
      translucencyByDistance: new Cesium.NearFarScalar(10, 1.0, c.maxDistance, 0.0),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, c.maxDistance),
      verticalOrigin: Cesium.VerticalOrigin.CENTER,
      horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      eyeOffset: new Cesium.Cartesian3(0, 0, -0.3),
      disableDepthTestDistance: 0,
    };
    let base;
    if (P.enabled) {
      const far = kind === 'taxi' ? P.taxiFarDist : P.runwayFarDist;
      const boost = kind === 'taxi' ? P.taxiBoost : P.runwayBoost;
      Object.assign(o, { sizeInMeters: true, width: 1, height: 1, scaleByDistance: new Cesium.NearFarScalar(P.nearDist, P.nearValue, far, boost) });
      base = c.size;
    } else {
      Object.assign(o, { sizeInMeters: false, scaleByDistance: new Cesium.NearFarScalar(c.nearDist, c.nearScale, c.farDist, c.farScale) });
      base = 1;
    }
    return { opts: o, base };
  }

  // Find a light texture URL (with GeoFS's cache buster) and turn it into a template
  function lightsUrlTemplate() {
    const re = /(runway|taxi|papi)(white|red|green|blue)/;
    const test = s => s && re.test(String(s)) ? String(s).replace(re, '__N__') : null;
    const near = geofs.runways && geofs.runways.nearRunways;
    for (const id in near || {}) for (const l of (near[id] && near[id].lights) || []) {
      const t = test(l && l._billboard && l._billboard._options && l._billboard._options.image); if (t) return t;
    }
    const tiles = geofs.airports && geofs.airports.simple3DTileProvider && geofs.airports.simple3DTileProvider.tiles;
    for (const id in tiles || {}) for (const l of (tiles[id] && tiles[id].lights) || []) {
      const t = test(l && l._billboard && l._billboard._options && l._billboard._options.image); if (t) return t;
    }
    return 'images/lights/__N__.png';
  }

  // ===========================================================================
  // OpenStreetMap (Overpass API)
  // ===========================================================================
  const OSM_ENDPOINTS = [
    'https://overpass-api.de/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter',
  ];
  const OSM_EP_KEY = 'alf.osmEndpoint';
  let osmEndpoint = null;
  try { osmEndpoint = localStorage.getItem(OSM_EP_KEY); } catch (e) { /* none */ }

  async function overpassGet(url, q, ms) {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), ms);
    try {
      const res = await fetch(url + '?data=' + encodeURIComponent(q), { signal: ctl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } finally { clearTimeout(to); }
  }

  // First the endpoint that worked last time; otherwise race all of them and remember the winner
  async function overpassQuery(q) {
    if (osmEndpoint) {
      try { return await overpassGet(osmEndpoint, q, 60000); } catch (e) { dbg('remembered endpoint failed', osmEndpoint, e && e.message); }
    }
    try {
      const { url, js } = await Promise.any(OSM_ENDPOINTS.map(url => overpassGet(url, q, 60000).then(js => ({ url, js }))));
      osmEndpoint = url;
      try { localStorage.setItem(OSM_EP_KEY, url); } catch (e) { /* ignore */ }
      log('OpenStreetMap via', url);
      return js;
    } catch (e) { return null; }
  }
  let osmQueue = Promise.resolve();
  let osmBusy = 0, osmFailAt = 0;   // for the status line in the panel
  const osmMem = new Map();

  function parseWidth(v) {
    if (!v) return null;
    const s = String(v).trim().toLowerCase();
    const n = parseFloat(s.replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) return null;
    return (s.includes('ft') || s.includes("'")) ? n * 0.3048 : n;
  }

  // bbox = [south, west, north, east] -> [{id, kind, ref, width, pts:[[lat,lon],...]}] or null
  function osmFetch(bbox) {
    const key = bbox.map(v => v.toFixed(3)).join(',');
    if (osmMem.has(key)) return osmMem.get(key);
    const p = (async () => {
      const ls = 'alf.osm2.' + key;
      try {
        const c = JSON.parse(localStorage.getItem(ls) || 'null');
        if (c && Date.now() - c.t < CONFIG.osm.cacheDays * 864e5) return c.ways;
      } catch (e) { /* no cache */ }
      const q = `[out:json][timeout:40];(way["aeroway"~"^(taxiway|taxilane|runway|apron)$"](${key});node["aeroway"="threshold"](${key}););out tags geom;`;
      const run = async () => {
        {
          {
            const js = await overpassQuery(q);
            if (!js) return null;
            const out = [];
            for (const e of js.elements || []) {
              const t = e.tags || {};
              if (e.type === 'way' && e.geometry && e.geometry.length >= 2) {
                out.push({ id: e.id, kind: t.aeroway, sub: t.runway || '', ref: t.ref || '', width: parseWidth(t.width),
                  pts: e.geometry.map(g => [+g.lat.toFixed(7), +g.lon.toFixed(7)]) });
              } else if (e.type === 'node' && Number.isFinite(e.lat)) {
                out.push({ id: e.id, kind: 'threshold', ref: t.ref || '', pts: [[+e.lat.toFixed(7), +e.lon.toFixed(7)]] });
              }
            }
            return out;
          }
        }
      };
      const job = osmQueue.then(run, run);
      osmQueue = job.then(() => new Promise(r => setTimeout(r, 300)), () => {});
      const ways = await job;
      if (ways) { try { localStorage.setItem(ls, JSON.stringify({ t: Date.now(), ways })); } catch (e) { /* quota */ } }
      else { osmMem.delete(key); log('OpenStreetMap not reachable, using GeoFS positions here'); }
      return ways;
    })();
    osmMem.set(key, p);
    osmBusy++;
    p.then((w) => { osmBusy--; if (!w) osmFailAt = Date.now(); }, () => { osmBusy--; osmFailAt = Date.now(); });
    return p;
  }

  function osmClearCache() {
    osmMem.clear();
    try { Object.keys(localStorage).filter(k => k.startsWith('alf.osm') || k.startsWith('alf.oa.')).forEach(k => localStorage.removeItem(k)); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------
  // OurAirports (worldwide runway data incl. displaced thresholds), fallback for OSM
  // ---------------------------------------------------------------------------
  const OA_URL = 'https://davidmegginson.github.io/ourairports-data/runways.csv';
  let oaIndex = null;

  function parseCsvLine(line) {
    const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function oaLoad() {
    if (!oaIndex) {
      oaIndex = (async () => {
        const res = await fetch(OA_URL);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const lines = (await res.text()).split(/\r?\n/);
        const head = parseCsvLine(lines[0]);
        const I = n => head.indexOf(n);
        const map = new Map();
        const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
        for (let i = 1; i < lines.length; i++) {
          if (!lines[i]) continue;
          const f = parseCsvLine(lines[i]);
          const ident = f[I('airport_ident')];
          if (!ident) continue;
          const rw = {
            le: [num(f[I('le_latitude_deg')]), num(f[I('le_longitude_deg')])], leHdg: num(f[I('le_heading_degT')]), leDisp: (num(f[I('le_displaced_threshold_ft')]) || 0) * 0.3048,
            he: [num(f[I('he_latitude_deg')]), num(f[I('he_longitude_deg')])], heHdg: num(f[I('he_heading_degT')]), heDisp: (num(f[I('he_displaced_threshold_ft')]) || 0) * 0.3048,
            leIdent: f[I('le_ident')], heIdent: f[I('he_ident')],
          };
          let a = map.get(ident); if (!a) map.set(ident, a = []); a.push(rw);
        }
        return map;
      })().catch(e => { log('OurAirports not reachable:', e && e.message); oaIndex = null; return null; });
    }
    return oaIndex;
  }

  // -> [displacement at threshold1 end, at threshold2 end] in metres, or null
  async function oaDisplacement(icao, geo) {
    if (!icao) return null;
    const key = 'alf.oa.' + icao;
    let list = null;
    try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && Date.now() - c.t < 30 * 864e5) list = c.list; } catch (e) { /* none */ }
    if (!list) {
      const map = await oaLoad();
      if (!map) return null;
      list = map.get(icao) || [];
      try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), list })); } catch (e) { /* quota */ }
    }
    const hasLL = p => Number.isFinite(p[0]) && Number.isFinite(p[1]);
    const mid = [(geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2];
    const pm = makeProj(mid[0], mid[1]);
    let best = null, bestScore = Infinity;
    for (const rw of list) {
      const both = hasLL(rw.le) && hasLL(rw.he);
      const brg = both ? bearingDeg(rw.le, rw.he) : rw.leHdg;
      if (!Number.isFinite(brg)) continue;
      const d = ((brg - geo.bearing) % 180 + 180) % 180;
      const ang = Math.min(d, 180 - d);
      if (ang > 6) continue;
      let dm = 0;
      if (both) {
        const [x1, y1] = pm.fwd(rw.le[0], rw.le[1]), [x2, y2] = pm.fwd(rw.he[0], rw.he[1]);
        dm = Math.hypot((x1 + x2) / 2, (y1 + y2) / 2);
        if (dm > 1500) continue;
      }
      const score = dm + ang * 100;
      if (score < bestScore) { bestScore = score; best = { rw, both, brg }; }
    }
    if (!best) return null;
    const { rw } = best;
    let leIsT1;
    if (hasLL(rw.le)) {
      const p = makeProj(rw.le[0], rw.le[1]);
      leIsT1 = Math.hypot(...p.fwd(geo.t1[0], geo.t1[1])) < Math.hypot(...p.fwd(geo.t2[0], geo.t2[1]));
    } else {
      const d = ((best.brg - geo.bearing) % 360 + 540) % 360 - 180;
      leIsT1 = Math.abs(d) < 90;
    }
    return leIsT1 ? [rw.leDisp, rw.heDisp] : [rw.heDisp, rw.leDisp];
  }

  // Polyline helpers (local metres)
  function polyline(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    return { p: pts, cum, len: cum[cum.length - 1] };
  }
  function pointAt(l, d) {
    const { p, cum } = l;
    let i = 0;
    while (i < p.length - 2 && cum[i + 1] < d) i++;
    const seg = cum[i + 1] - cum[i] || 1;
    const t = Math.max(0, Math.min(1, (d - cum[i]) / seg));
    const tx = (p[i + 1].x - p[i].x) / seg, ty = (p[i + 1].y - p[i].y) / seg;
    return { x: p[i].x + (p[i + 1].x - p[i].x) * t, y: p[i].y + (p[i + 1].y - p[i].y) * t, tx, ty };
  }
  function heightAt(l, d) {
    if (!l.hs || !l.hs.length) return undefined;
    const f = l.len ? d / l.len * (l.hs.length - 1) : 0;
    const i = Math.min(l.hs.length - 2, Math.max(0, Math.floor(f)));
    if (l.hs.length === 1) return l.hs[0].h;
    return lerp(l.hs[i].h, l.hs[i + 1].h, f - i);
  }
  function pointInPoly(x, y, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function distToSegment(x, y, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2));
    return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
  }

  // ===========================================================================
  // Dusk / dawn fade
  // ===========================================================================
  let fadeFactor = 1, sunElev = null;
  const fadeTargets = new Set(); // billboard collections that fade (not PAPI)
  const scratchColor = { c: null };

  function sunElevationDeg(lat, lon) {
    const time = geofs.api.viewer.clock.currentTime;
    const sunI = Cesium.Simon1994PlanetaryPositions.computeSunPositionInEarthInertialFrame(time);
    const m = Cesium.Transforms.computeTemeToPseudoFixedMatrix(time);
    const sun = Cesium.Matrix3.multiplyByVector(m, sunI, new Cesium.Cartesian3());
    const obs = Cesium.Cartesian3.fromDegrees(lon, lat, 0);
    const up = Cesium.Ellipsoid.WGS84.geodeticSurfaceNormal(obs, new Cesium.Cartesian3());
    const dir = Cesium.Cartesian3.normalize(Cesium.Cartesian3.subtract(sun, obs, new Cesium.Cartesian3()), new Cesium.Cartesian3());
    return Math.asin(Cesium.Cartesian3.dot(up, dir)) / DEG;
  }

  function computeFade() {
    if (!CONFIG.fade.enabled) return 1;
    try {
      const cam = geofs.api.viewer.scene.camera.positionCartographic;
      sunElev = sunElevationDeg(cam.latitude / DEG, cam.longitude / DEG);
      const { sunOff, sunFull } = CONFIG.fade;
      return clamp01((sunOff - sunElev) / (sunOff - sunFull));
    } catch (e) { dbg('sun calc failed', e); sunElev = null; return 1; }
  }

  function addFading(coll, opts, baseAlpha) {
    const b = coll.add(opts);
    b._alfBase = baseAlpha;
    const c = Cesium.Color.clone(b.color);
    c.alpha = baseAlpha * fadeFactor * (coll._alfMul ?? 1);
    b.color = c;
    return b;
  }

  function applyFade(coll) {
    if (!coll || coll.isDestroyed()) return;
    scratchColor.c = scratchColor.c || new Cesium.Color();
    const mul = fadeFactor * (coll._alfMul ?? 1);
    for (let i = 0; i < coll.length; i++) {
      const b = coll.get(i);
      if (b._alfBase === undefined) continue;
      const c = Cesium.Color.clone(b.color, scratchColor.c);
      c.alpha = b._alfBase * mul;
      b.color = c;
    }
  }

  function fadeTick() {
    const f = computeFade();
    const crossed = (f <= 0.005) !== (fadeFactor <= 0.005);
    if (Math.abs(f - fadeFactor) < 0.01 && !crossed) return;
    fadeFactor = f;
    for (const c of fadeTargets) { if (c.isDestroyed()) fadeTargets.delete(c); else applyFade(c); }
    taxiUpdateVisibility();
  }

  // ===========================================================================
  // TAXIWAY
  // ===========================================================================
  function taxiParseTriplets(items) {
    const out = [];
    for (let i = 0; i < items.length;) {
      const a = items[i], b = items[i + 1], c = items[i + 2];
      if (a.type === 'blue' && b && b.type === 'green' && c && c.type === 'blue') { out.push({ C: b, L: a, R: c }); i += 3; }
      else if (a.type === 'green') { out.push({ C: a }); i += 1; }
      else { out.push({ single: a }); i += 1; }
    }
    return out;
  }

  function turnDeg(a, b, c) {
    const v1x = b.x - a.x, v1y = b.y - a.y, v2x = c.x - b.x, v2y = c.y - b.y;
    const n = Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y);
    if (!n) return 0;
    return Math.acos(Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / n))) / DEG;
  }

  // Distances along an OSM line where green lights go: closer together in curves
  function greenStations(l, cfg) {
    const S = Math.max(1, cfg.centerStraight), C = Math.max(1, Math.min(S, cfg.centerCurve));
    if (l.len <= C) return l.len > 1 ? [0, l.len] : [0];
    const out = [0];
    let d = 0;
    while (true) {
      const a = pointAt(l, d), b = pointAt(l, Math.min(l.len, d + S));
      const ang = Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.ty * b.ty)));
      const step = ang > 1e-3 && S / ang < cfg.curveRadius ? C : S;
      if (d + step >= l.len - step * 0.4) break;
      d += step;
      out.push(d);
    }
    out.push(l.len);
    return out;
  }
  // Spacing between two GeoFS nodes, from how much the line turns there
  function segSpacing(p0, n, m, p3, cfg) {
    const S = Math.max(1, cfg.centerStraight), C = Math.max(1, Math.min(S, cfg.centerCurve));
    const d = dist(n, m);
    const turn = (turnDeg(p0, n, m) + turnDeg(n, m, p3)) / 2 * DEG;
    return turn > 1e-3 && d / turn < cfg.curveRadius ? C : S;
  }

  function taxiLayout(items, cfg) {
    const res = [];
    if (!items.length) return res;
    const useEdges = cfg.edges !== 'off';
    const proj = makeProj(items[0].lat, items[0].lon);
    const P = it => { const [x, y] = proj.fwd(it.lat, it.lon); return { x, y, h: it.h }; };
    const out = (p, type) => { const [lat, lon] = proj.inv(p.x, p.y); res.push({ lat, lon, h: p.h, type }); };

    const greens = [], blues = []; // blues: { p, chain, lateral }

    const chains = [];
    let cur = [];
    for (const t of taxiParseTriplets(items)) {
      if (t.single) {
        if (t.single.type === 'green') greens.push({ p: P(t.single), chain: -1 });
        else if (t.single.type === 'blue') { if (useEdges) blues.push({ p: P(t.single), chain: -1, lateral: 0 }); }
        else out(P(t.single), t.single.type);
        continue;
      }
      const node = { c: P(t.C), l: t.L ? P(t.L) : null, r: t.R ? P(t.R) : null };
      const prev = cur[cur.length - 1], prev2 = cur[cur.length - 2];
      if (prev) {
        const d = dist(prev.c, node.c);
        if (d > cfg.maxGap || d < 0.5 || (prev2 && turnDeg(prev2.c, prev.c, node.c) > cfg.maxTurnDeg)) { chains.push(cur); cur = []; }
      }
      const last = cur[cur.length - 1];
      if (last && last.l && last.r && node.l && node.r &&
          dist(last.l, node.r) + dist(last.r, node.l) < dist(last.l, node.l) + dist(last.r, node.r)) {
        [node.l, node.r] = [node.r, node.l];
      }
      cur.push(node);
    }
    if (cur.length) chains.push(cur);

    chains.forEach((ch, ci) => {
      for (const n of ch) {
        for (const s of ['l', 'r']) {
          const e = n[s];
          if (!e) continue;
          let ox = e.x - n.c.x, oy = e.y - n.c.y;
          const len = Math.hypot(ox, oy);
          if (len > cfg.edgeOutlier || len < 0.3 || (cfg.noEdgesOnApron && len > cfg.apronHalfWidth)) { n[s] = null; continue; }
          if (cfg.edgeMaxHalfWidth > 0 && len > cfg.edgeMaxHalfWidth) { const k = cfg.edgeMaxHalfWidth / len; ox *= k; oy *= k; }
          n[s + 'o'] = { x: ox, y: oy, h: e.h, len: Math.hypot(ox, oy) };
        }
      }
      if (cfg.smoothing > 0 && ch.length > 2) {
        const sm = ch.map((n, i) => {
          if (i === 0 || i === ch.length - 1) return { ...n.c };
          const a = ch[i - 1].c, b = ch[i + 1].c, s = cfg.smoothing;
          return { x: n.c.x + s * ((a.x + b.x) / 2 - n.c.x), y: n.c.y + s * ((a.y + b.y) / 2 - n.c.y), h: n.c.h };
        });
        ch.forEach((n, i) => { n.c = sm[i]; });
      }
      for (const n of ch) for (const s of ['l', 'r']) { const o = n[s + 'o']; n[s] = o ? { x: n.c.x + o.x, y: n.c.y + o.y, h: o.h } : null; }

      for (let i = 0; i < ch.length; i++) {
        const n = ch[i];
        greens.push({ p: n.c, chain: ci });
        if (useEdges) for (const s of ['l', 'r']) if (n[s]) blues.push({ p: n[s], chain: ci, lateral: n[s + 'o'].len });
        const m = ch[i + 1];
        if (!m) continue;
        const p0 = ch[i - 1] || n, p3 = ch[i + 2] || m;
        const d = dist(n.c, m.c);
        const nc = Math.max(1, Math.round(d / segSpacing(p0.c, n.c, m.c, p3.c, cfg)));
        for (let k = 1; k < nc; k++) greens.push({ p: catmull(p0.c, n.c, m.c, p3.c, k / nc), chain: ci });
        if (!useEdges) continue;
        const ne = Math.max(1, Math.round(d / cfg.edgeSpacing));
        for (const s of ['l', 'r']) {
          if (ne < 2 || !n[s] || !m[s]) continue;
          const q0 = p0[s] || n[s], q3 = p3[s] || m[s];
          for (let k = 1; k < ne; k++) {
            blues.push({ p: catmull(q0, n[s], m[s], q3, k / ne), chain: ci, lateral: lerp(n[s + 'o'].len, m[s + 'o'].len, k / ne) });
          }
        }
      }
    });

    for (const g of greens) out(g.p, 'green');

    // Drop blue lights that are closer to ANOTHER taxiway's centerline than to their own
    // (junctions, aprons with many taxilanes)
    let hash = null;
    const CELL = 20;
    if (cfg.noEdgesOnApron && blues.length) {
      hash = new Map();
      for (const g of greens) {
        if (g.chain < 0) continue;
        const k = Math.floor(g.p.x / CELL) + ',' + Math.floor(g.p.y / CELL);
        let arr = hash.get(k); if (!arr) hash.set(k, arr = []); arr.push(g);
      }
    }
    for (const b of blues) {
      if (hash && b.chain >= 0 && b.lateral > 0) {
        const r = Math.min(CELL, 0.8 * b.lateral), r2 = r * r;
        const cx = Math.floor(b.p.x / CELL), cy = Math.floor(b.p.y / CELL);
        let bad = false;
        for (let dx = -1; dx <= 1 && !bad; dx++) for (let dy = -1; dy <= 1 && !bad; dy++) {
          const arr = hash.get((cx + dx) + ',' + (cy + dy));
          if (!arr) continue;
          for (const g of arr) {
            if (g.chain === b.chain) continue;
            const ex = g.p.x - b.p.x, ey = g.p.y - b.p.y;
            if (ex * ex + ey * ey < r2) { bad = true; break; }
          }
        }
        if (bad) continue;
      }
      out(b.p, 'blue');
    }
    return res;
  }

  // Taxiway lights generated from OSM centerlines (exact positions)
  function osmTaxiLayout(osm, cfg) {
    const { proj, lines, aprons, runways, rect } = osm;
    const res = [];
    const greens = [], blues = [];
    const seen = new Set();
    lines.forEach((l, li) => {
      for (const d of greenStations(l, cfg)) {
        const q = pointAt(l, d);
        const key = Math.round(q.x) + ',' + Math.round(q.y);
        if (seen.has(key)) continue;
        seen.add(key);
        greens.push({ x: q.x, y: q.y, h: heightAt(l, d), chain: li });
      }
      if (cfg.edges === 'off' || (l.kind === 'taxilane' && !CONFIG.osm.taxilaneEdges)) return;
      const half = (l.width || CONFIG.osm.taxiwayWidth) / 2 + CONFIG.osm.edgeOffset;
      const ne = Math.max(1, Math.round(l.len / cfg.edgeSpacing));
      for (let k = 0; k <= ne; k++) {
        const d = l.len * k / ne, q = pointAt(l, d), h = heightAt(l, d);
        for (const sg of [1, -1]) blues.push({ x: q.x - q.ty * half * sg, y: q.y + q.tx * half * sg, h, chain: li, lateral: half });
      }
    });

    const CELL = 30, hash = new Map();
    for (const g of greens) {
      const k = Math.floor(g.x / CELL) + ',' + Math.floor(g.y / CELL);
      let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(g);
    }
    const nearOther = b => {
      const r = Math.min(CELL, 0.8 * b.lateral), r2 = r * r;
      const cx = Math.floor(b.x / CELL), cy = Math.floor(b.y / CELL);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const g of hash.get((cx + dx) + ',' + (cy + dy)) || []) {
          if (g.chain !== b.chain && (g.x - b.x) ** 2 + (g.y - b.y) ** 2 < r2) return true;
        }
      }
      return false;
    };
    const onOsmRunway = b => runways.some(rw => {
      for (let i = 0; i < rw.p.length - 1; i++) if (distToSegment(b.x, b.y, rw.p[i], rw.p[i + 1]) < rw.width / 2 + cfg.runwayMargin) return true;
      return false;
    });

    const emit = (q, type) => {
      const [lat, lon] = proj.inv(q.x, q.y);
      if (lat < rect.s || lat >= rect.n || lon < rect.w || lon >= rect.e) return; // each tile owns its own area
      res.push({ lat, lon, h: q.h, type });
    };
    for (const g of greens) emit(g, 'green');
    const bseen = new Set();
    for (const b of blues) {
      const key = Math.round(b.x / 2) + ',' + Math.round(b.y / 2);
      if (bseen.has(key)) continue;
      bseen.add(key);
      if (cfg.noEdgesOnApron && (nearOther(b) || aprons.some(a => pointInPoly(b.x, b.y, a)))) continue;
      if (cfg.noEdgesOnRunway && onOsmRunway(b)) continue;
      emit(b, 'blue');
    }
    return res;
  }

  // One OSM request per z10 tile (+ margin), shared by taxiways and runways
  const OSM_MARGIN = 0.03;
  function osmTileBox(lat, lon) {
    const size = 180 / 1024;
    const x = Math.floor((lon + 180) / size), y = Math.floor((90 - lat) / size);
    const w = -180 + x * size, n = 90 - y * size;
    return [n - size - OSM_MARGIN, w - OSM_MARGIN, n + OSM_MARGIN, w + size + OSM_MARGIN];
  }

  function tileRect(id) {
    const [z, x, y] = String(id).split('_').map(Number);
    const size = 180 / Math.pow(2, z);
    const w = -180 + x * size, n = 90 - y * size;
    return { s: n - size, w, n, e: w + size };
  }

  async function taxiLoadOsm(id, st) {
    st.osmLoading = true;
    const rect = tileRect(id);
    const ways = await osmFetch(osmTileBox((rect.s + rect.n) / 2, (rect.w + rect.e) / 2));
    st.osmLoading = false;
    if (taxiState.get(id) !== st) return;
    if (!ways) { st.osmStatus = 'failed'; return; }
    const taxi = ways.filter(w => w.kind === 'taxiway' || w.kind === 'taxilane');
    if (!taxi.length) { st.osmStatus = 'none'; return; }

    const proj = makeProj((rect.s + rect.n) / 2, (rect.w + rect.e) / 2);
    const toXY = ([lat, lon]) => { const [x, y] = proj.fwd(lat, lon); return { x, y }; };
    const lines = taxi.map(w => Object.assign(polyline(w.pts.map(toXY)), { kind: w.kind, width: w.width })).filter(l => l.len > 1);
    const aprons = ways.filter(w => w.kind === 'apron' && w.pts.length > 3).map(w => w.pts.map(toXY));
    const runways = ways.filter(w => w.kind === 'runway').map(w => ({ p: w.pts.map(toXY), width: w.width || 45 }));

    let mode = 'clamp';
    if (CONFIG.taxi.heightMode === 'sample') {
      const samples = [];
      for (const l of lines) {
        l.hs = [];
        const n = Math.max(1, Math.ceil(l.len / 25));
        for (let k = 0; k <= n; k++) {
          const q = pointAt(l, l.len * k / n);
          const [lat, lon] = proj.inv(q.x, q.y);
          const smp = { lat, lon };
          l.hs.push(smp); samples.push(smp);
        }
      }
      if (await sampleHeights(samples)) mode = 'sample';
      else for (const l of lines) l.hs = null;
    }
    if (taxiState.get(id) !== st) return;
    st.osm = { proj, lines, aprons, runways, rect, mode };
    st.osmStatus = 'ok';
    taxiRender(st);
  }

  const taxiState = new Map(); // tileId -> state

  function taxiReadItems(tile) {
    const wrappers = (tile.lights || []).map(l => l && l._billboard).filter(Boolean);
    const items = [];
    for (const w of wrappers) {
      const lla = w._lla || (w.getLla && w.getLla());
      if (!lla) continue;
      const img = w._options && w._options.image;
      const s = String(img || '');
      items.push({ lat: lla[0], lon: lla[1], type: s.includes('taxigreen') ? 'green' : s.includes('taxiblue') ? 'blue' : 'other', img });
    }
    return { wrappers, items };
  }

  function taxiSetOriginals(st, visible) {
    for (const w of st.originals || []) { const b = w._billboard; if (b && b.show !== visible) b.show = visible; }
  }

  async function taxiPrepare(id, st) {
    const cfg = CONFIG.taxi;
    const { wrappers, items } = taxiReadItems(st.tile);
    st.originals = wrappers;
    const tpl = lightsUrlTemplate();
    st.imgs = { green: tpl.replace('__N__', 'taxigreen'), blue: tpl.replace('__N__', 'taxiblue') };
    for (const it of items) if (it.img && it.type !== 'other') st.imgs[it.type] = it.img;
    if (!items.length) {
      // GeoFS has no taxiway lights here: OpenStreetMap can still provide them
      const r = tileRect(id);
      st.bbox = [r.s, r.n, r.w, r.e];
      st.items = []; st.mode = 'clamp'; st.status = 'ready';
      taxiRender(st);
      return;
    }
    let mode = cfg.heightMode;
    if (mode === 'sample' && !(await sampleHeights(items))) { mode = 'clamp'; log('Taxi tile', id, ': terrain sampling not available, clamp mode'); }
    if (taxiState.get(id) !== st || geofs.airports.simple3DTileProvider.tiles[id] !== st.tile) return;
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
    for (const it of items) { a = Math.min(a, it.lat); b = Math.max(b, it.lat); c = Math.min(c, it.lon); d = Math.max(d, it.lon); }
    st.bbox = [a, b, c, d];
    st.items = items;
    st.mode = mode;
    st.status = 'ready';
    taxiRender(st);
  }

  function taxiWantsOsm(st) {
    return CONFIG.osm.enabled && CONFIG.osm.taxiways && !st.osm && !st.osmLoading && st.osmStatus === undefined;
  }

  // Lights are split into blocks of TAXI_CELL x TAXI_CELL m, each with its own collections.
  // Blocks that are out of view or too far away are switched off as a whole, so the GPU never sees them.
  const TAXI_CELL = 500;
  function taxiDropCells(st) {
    for (const c of st.cells || []) { removePrimitive(c.near); removePrimitive(c.far); }
    st.cells = null;
  }

  function taxiRender(st) {
    taxiDropCells(st);
    const cfg = CONFIG.taxi;
    if (!cfg.enabled || !st.items) { taxiSetOriginals(st, true); return; }
    if (taxiWantsOsm(st)) taxiLoadOsm(st.id, st).catch(e => { st.osmLoading = false; st.osmStatus = 'failed'; console.warn('[AirportLightsFix] OSM', e); });
    const useOsm = CONFIG.osm.enabled && CONFIG.osm.taxiways && st.osm;
    const mode = useOsm ? st.osm.mode : st.mode;
    let layout = useOsm ? osmTaxiLayout(st.osm, cfg) : taxiLayout(st.items, cfg);
    st.source = useOsm ? 'osm' : 'geofs';
    if (cfg.noEdgesOnRunway) layout = layout.filter(p => p.type !== 'blue' || !onAnyRunway(p.lat, p.lon, cfg.runwayMargin));
    st.rwyKey = taxiRunwayKey(st);
    st.count = layout.length;
    st.cells = [];
    if (!layout.length) { taxiSetOriginals(st, false); return; }

    const { opts, base } = lightOpts(cfg, 'taxi');
    const alpha = {
      green: cfg.greenBrightness,
      blue: cfg.blueBrightness * (cfg.edges === 'dim' ? cfg.dimFactor : 1),
      other: cfg.greenBrightness,
    };
    // brightness above 100 %: the light cannot get more opaque, so its glow grows instead
    const glow = a => (a > 1 ? 1 + (a - 1) * 0.8 : 1);
    const far = CONFIG.perspective.enabled && cfg.farEnabled;
    let farOpts = null, b0 = 0, b1 = cfg.maxDistance;
    if (far) {
      b0 = Math.max(30, cfg.farSwitch - cfg.farBand / 2); b1 = cfg.farSwitch + cfg.farBand / 2;
      opts.translucencyByDistance = new Cesium.NearFarScalar(b0, 1.0, b1, 0.0);
      opts.distanceDisplayCondition = new Cesium.DistanceDisplayCondition(0, b1);
      const k = cfg.farSize / 64;
      farOpts = {
        sizeInMeters: false,
        scaleByDistance: new Cesium.NearFarScalar(b0, cfg.farNearPx * k, cfg.farModeDist, cfg.farFarPx * k),
        translucencyByDistance: new Cesium.NearFarScalar(b0, 0.0, b1, 1.0),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(b0, cfg.maxDistance),
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        eyeOffset: new Cesium.Cartesian3(0, 0, -2),
        disableDepthTestDistance: 0,
      };
    }
    st.nearUntil = b1; st.farFrom = far ? b0 : Infinity; st.farUntil = cfg.maxDistance;

    // sort the lights into blocks
    const proj = makeProj(layout[0].lat, layout[0].lon);
    const groups = new Map();
    for (const p of layout) {
      const [x, y] = proj.fwd(p.lat, p.lon);
      const key = Math.floor(x / TAXI_CELL) + ',' + Math.floor(y / TAXI_CELL);
      let g = groups.get(key); if (!g) groups.set(key, g = []);
      g.push({ p, x, y });
    }
    let groundH = 0;
    try { const c = geofs.api.viewer.scene.camera.positionCartographic; groundH = geofs.api.viewer.scene.globe.getHeight(c) || 0; } catch (e) { /* no terrain yet */ }

    for (const g of groups.values()) {
      const near = newCollection();
      const farColl = far ? newCollection() : null;
      let sx = 0, sy = 0, sh = 0, nh = 0, fi = 0;
      for (const { p, x, y } of g) {
        sx += x; sy += y;
        if (Number.isFinite(p.h)) { sh += p.h; nh++; }
        const image = st.imgs[p.type] || st.imgs.green;
        if (!image) continue;
        const a = alpha[p.type] ?? alpha.other;
        const pos = positionOpts(p, mode, cfg.heightOffset);
        addFading(near, Object.assign({}, opts, pos, {
          image, color: Cesium.Color.WHITE, rotation: rot(), scale: base * jit() * glow(a),
        }), Math.min(1, a));
        if (farColl && (fi++ % 2) === 0) {          // every other light: far away close spacing only shimmers
          const fa = a * cfg.farBoost;
          addFading(farColl, Object.assign({}, farOpts, pos, {
            image: farTexture(p.type === 'blue' ? 'blue' : 'green'), color: Cesium.Color.WHITE, scale: glow(fa),
          }), Math.min(1, fa));
        }
      }
      const cx = sx / g.length, cy = sy / g.length;
      let r = 0;
      for (const q of g) r = Math.max(r, Math.hypot(q.x - cx, q.y - cy));
      const [clat, clon] = proj.inv(cx, cy);
      const ch = nh ? sh / nh : groundH;
      near.show = false; fadeTargets.add(near);
      if (farColl) { farColl.show = false; fadeTargets.add(farColl); }
      st.cells.push({ near, far: farColl, center: Cesium.Cartesian3.fromDegrees(clon, clat, ch), radius: r + 5 });
    }
    taxiSetOriginals(st, false);
    taxiCull();
  }

  function taxiCleanup(st) { taxiDropCells(st); taxiSetOriginals(st, true); }

  // Switch blocks on/off: only what is in view and within reach is drawn.
  const cullSphere = { center: null, radius: 0 };
  let cullVolume = null;
  function taxiCull() {
    let cam = null;
    try { cam = geofs.api.viewer.scene.camera; } catch (e) { return; }
    if (!cam) return;
    const on = CONFIG.taxi.enabled && fadeFactor > 0.005;
    cullVolume = null;
    try { cullVolume = cam.frustum.computeCullingVolume(cam.positionWC, cam.directionWC, cam.upWC); } catch (e) { /* no frustum test */ }
    const M = 60; // m margin: the camera moves between two checks
    for (const st of taxiState.values()) {
      for (const c of st.cells || []) {
        if (c.near.isDestroyed()) continue;
        let vis = on;
        const dNear = Cesium.Cartesian3.distance(cam.positionWC, c.center) - c.radius;  // closest possible light
        const dFar = dNear + 2 * c.radius;                                                  // farthest possible light
        if (vis && cullVolume) {
          const bs = new Cesium.BoundingSphere(c.center, c.radius + M);
          vis = cullVolume.computeVisibility(bs) !== Cesium.Intersect.OUTSIDE;
        }
        const n = vis && dNear < st.nearUntil + M;
        if (c.near.show !== n) c.near.show = n;
        if (c.far) {
          const f = vis && dNear < st.farUntil + M && dFar > st.farFrom - M;
          if (c.far.show !== f) c.far.show = f;
        }
      }
    }
  }

  function taxiUpdateVisibility() { taxiCull(); }

  function taxiTick() {
    const prov = geofs.airports && geofs.airports.simple3DTileProvider;
    if (!prov || !prov.tiles) return;
    const tiles = prov.tiles;
    for (const [id, st] of taxiState) if (tiles[id] !== st.tile) { taxiCleanup(st); taxiState.delete(id); }
    if (!CONFIG.taxi.enabled) return;
    for (const id in tiles) {
      const t = tiles[id];
      const n = (t && t.lights && t.lights.length) || 0;
      const st = taxiState.get(id);
      if (!st) { taxiState.set(id, { id, tile: t, lastLen: n, stable: 0, status: 'wait' }); continue; }
      if (st.status === 'ready') {
        const b = st.originals && st.originals[0] && st.originals[0]._billboard;
        if (b && b.show) taxiSetOriginals(st, false);
        // re-render when runways near this tile changed (blue-on-runway filter)
        if (CONFIG.taxi.noEdgesOnRunway && st.items && st.items.length && taxiRunwayKey(st) !== st.rwyKey) taxiRender(st);
        continue;
      }
      if (st.status !== 'wait') continue;
      if (n !== st.lastLen) { st.lastLen = n; st.stable = 0; continue; }
      const osmOnly = n === 0;
      if (osmOnly && !(CONFIG.osm.enabled && CONFIG.osm.taxiways)) continue;
      if (++st.stable >= (osmOnly ? 4 : 1)) {
        st.status = 'busy';
        taxiPrepare(id, st).catch(e => { console.warn('[AirportLightsFix] taxi tile', id, e); st.status = 'error'; });
      }
    }
  }

  function taxiRerenderAll() {
    for (const st of taxiState.values()) {
      if (st.status === 'ready') taxiRender(st);
      else if (!CONFIG.taxi.enabled) taxiCleanup(st);
    }
  }

  // ===========================================================================
  // RUNWAY
  // Frame: s = metres along runway from threshold 1, x = metres LEFT of direction 1.
  // Groups: 'all' always, 'd1' when heading threshold1->2, 'd2' the other way.
  // ===========================================================================
  function centerColor(distToEnd, idx) {
    if (distToEnd < 300) return 'red';
    if (distToEnd < 900) return idx % 2 ? 'red' : 'white';
    return 'white';
  }

  // D1 / D2 = displaced threshold distance from the threshold1 / threshold2 runway end
  function runwayLayout(L, w, cfg, D1 = 0, D2 = 0) {
    const lights = [], papis = [];
    let role = 'center', idx = 0;
    const add = (s, x, kind, grp) => lights.push({ s, x, kind, grp, role, idx });
    const hw = w / 2;
    if (D1 + D2 > L - 500) { D1 = 0; D2 = 0; }
    const T1 = D1, T2 = L - D2;

    if (cfg.centerSpacing > 0) {
      const n = Math.max(2, Math.round(L / cfg.centerSpacing));
      for (let i = 1; i < n; i++) {
        const s = L * i / n;
        if (!cfg.colorCoding) { add(s, 0, 'white', 'all'); continue; }
        const c1 = centerColor(L - s, i), c2 = centerColor(s, n - i);
        if (c1 === c2 && c1 === 'white') add(s, 0, c1, 'all');
        else { add(s, 0, c1, 'd1'); add(s, 0, c2, 'd2'); add(s, 0, 'white', 'n'); }
      }
    }

    role = 'edge';
    if (cfg.edgeSpacing > 0) {
      const n = Math.max(1, Math.ceil(L / cfg.edgeSpacing));
      const ex = hw + cfg.edgeOutset;
      for (let i = 0; i <= n; i++) {
        const s = L * i / n;
        idx = i;
        // before a displaced threshold the edge lights show red towards the approach
        const yz = cfg.colorCoding && cfg.cautionZone;
        const c1 = s < T1 - 0.5 ? 'red' : (yz && L - s < 600 ? 'yellow' : 'white');
        const c2 = s > T2 + 0.5 ? 'red' : (yz && s < 600 ? 'yellow' : 'white');
        for (const x of [ex, -ex]) {
          if (c1 === c2 && c1 === 'white') add(s, x, c1, 'all');
          else { add(s, x, c1, 'd1'); add(s, x, c2, 'd2'); add(s, x, 'white', 'n'); }
        }
      }
    }

    role = 'threshold'; idx = 0;
    const m = Math.max(2, Math.round(w / cfg.thresholdSpacing));
    for (let j = 0; j <= m; j++) {
      const x = -hw + w * j / m;
      add(0, x, 'red', 'd2');                   // runway end for direction 2
      add(L, x, 'red', 'd1');                   // runway end for direction 1
      add(T1, x, 'green', 'd1');                // threshold direction 1 (maybe displaced)
      add(T2, x, 'green', 'd2');                // threshold direction 2
      add(T1, x, 'green', 'n');                 // neutral (runway not in use): thresholds only
      add(T2, x, 'green', 'n');
    }

    for (const d of [{ grp: 'd1', thr: T1, sign: 1 }, { grp: 'd2', thr: T2, sign: -1 }]) {
      const at = a => d.thr + d.sign * a;

      role = 'threshold';
      if (cfg.wingBars) for (let k = 0; k < 5; k++) for (const side of [1, -1]) add(d.thr, side * (hw + 3 + k * 2.5), 'green', d.grp);

      role = 'tdz';
      if (cfg.tdz) {
        const len = Math.min(cfg.tdzLength, (T2 - T1) / 2 - 30);
        for (let a = 60; a <= len; a += cfg.tdzSpacing)
          for (const side of [1, -1]) for (let k = 0; k < cfg.tdzLights; k++) { idx = k; add(at(a), side * (cfg.tdzInner + k * 1.5), 'white', d.grp); }
      }
      idx = 0;

      role = 'approach';
      if (cfg.approach) {
        for (let a = cfg.approachSpacing; a <= cfg.approachLength + 0.1; a += cfg.approachSpacing) {
          const s = at(-a);
          for (let k = -2; k <= 2; k++) add(s, k, 'white', d.grp);
          if (a % 150 < 0.1) {
            const half = 6 + a / 50;
            for (let x = 3.5; x <= half + 0.01; x += 2.5) { add(s, x, 'white', d.grp); add(s, -x, 'white', d.grp); }
          }
          if (cfg.approachCat2 && a <= 270)
            for (const side of [1, -1]) for (let k = 0; k < 3; k++) add(s, side * (cfg.tdzInner + k * 1.5), 'red', d.grp);
        }
      }

      if (cfg.papi) {
        for (let k = 0; k < 4; k++)
          papis.push({ s: at(cfg.papiDistance), x: d.sign * (hw + cfg.papiEdgeGap + k * cfg.papiSpacing), angle: cfg.papiAngles[k], grp: d.grp });
      }
    }
    return { lights, papis };
  }

  function toLatLon(c) {
    if (!c) return null;
    if (Array.isArray(c)) return [c[0], c[1]];
    if (c.x !== undefined) { const k = Cesium.Cartographic.fromCartesian(c); return k ? [k.latitude / DEG, k.longitude / DEG] : null; }
    return null;
  }
  const cesiumOf = l => l && l._billboard && l._billboard._billboard;

  function runwayGeo(r) {
    const t1 = toLatLon(r.threshold1Cartesian) || toLatLon(r.threshold1);
    const t2 = toLatLon(r.threshold2Cartesian) || toLatLon(r.threshold2);
    if (!t1 || !t2) return null;
    return geoFromEnds(t1, t2, r.widthMeters || (r.widthFeet ? r.widthFeet * 0.3048 : 45));
  }

  function bearingDeg(a, b) { const [x, y] = makeProj(a[0], a[1]).fwd(b[0], b[1]); return Math.atan2(x, y) / DEG; }

  // Replace GeoFS runway position by the matching OpenStreetMap runway
  async function runwayGeoFromOsm(geo) {
    const ways = await osmFetch(osmTileBox((geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2));
    if (!ways) return null;
    const mid = [(geo.t1[0] + geo.t2[0]) / 2, (geo.t1[1] + geo.t2[1]) / 2];
    const pm = makeProj(mid[0], mid[1]);
    let best = null, bestD = Infinity;
    for (const w of ways) {
      if (w.kind !== 'runway') continue;
      const a = w.pts[0], b = w.pts[w.pts.length - 1];
      const [ax, ay] = pm.fwd(a[0], a[1]), [bx, by] = pm.fwd(b[0], b[1]);
      if (Math.hypot(bx - ax, by - ay) < 300) continue;
      const d = ((bearingDeg(a, b) - geo.bearing) % 180 + 180) % 180;
      if (Math.min(d, 180 - d) > 5) continue;
      const dm = Math.hypot((ax + bx) / 2, (ay + by) / 2);
      if (dm > Math.max(800, geo.L / 3)) continue;
      if (dm < bestD) { bestD = dm; best = { a, b, w }; }
    }
    if (!best) return null;
    let { a, b } = best;
    const d = ((bearingDeg(a, b) - geo.bearing) % 360 + 540) % 360 - 180;
    if (Math.abs(d) > 90) [a, b] = [b, a];
    const width = best.w.width || geo.w;
    const base = geoFromEnds(a, b, width);

    // Runway may be split into pieces (e.g. runway=displaced_threshold sections): take the union
    let sMin = 0, sMax = base.L;
    const dispSeg = [];
    for (const w of ways) {
      if (w.kind !== 'runway') continue;
      const ends = [w.pts[0], w.pts[w.pts.length - 1]].map(p => base.toSX(p[0], p[1]));
      if (ends.some(([, x]) => Math.abs(x) > width / 2 + 5)) continue;
      const s0 = Math.min(ends[0][0], ends[1][0]), s1 = Math.max(ends[0][0], ends[1][0]);
      if (s1 < -1500 || s0 > base.L + 1500) continue;
      sMin = Math.min(sMin, s0); sMax = Math.max(sMax, s1);
      if (w.sub === 'displaced_threshold') dispSeg.push([s0, s1]);
    }
    const g = geoFromEnds(base.toLL(sMin, 0), base.toLL(sMax, 0), width);
    const L = sMax - sMin;
    for (const [s0, s1] of dispSeg) {
      if (Math.abs(s0 - sMin) < 15) { g.disp1 = Math.max(g.disp1, s1 - sMin); g.dispKnown1 = true; }
      if (Math.abs(s1 - sMax) < 15) { g.disp2 = Math.max(g.disp2, sMax - s0); g.dispKnown2 = true; }
    }
    for (const w of ways) {
      if (w.kind !== 'threshold') continue;
      const [s, x] = base.toSX(w.pts[0][0], w.pts[0][1]);
      if (Math.abs(x) > width / 2 + 10 || s < sMin - 10 || s > sMax + 10) continue;
      const fromStart = s - sMin, fromEnd = sMax - s;
      if (fromStart < L / 2) { if (fromStart > 20) g.disp1 = Math.max(g.disp1, fromStart); g.dispKnown1 = true; }
      else { if (fromEnd > 20) g.disp2 = Math.max(g.disp2, fromEnd); g.dispKnown2 = true; }
    }
    return g;
  }

  function geoFromEnds(t1, t2, w) {
    const proj = makeProj(t1[0], t1[1]);
    const [ex, ey] = proj.fwd(t2[0], t2[1]);
    const L = Math.hypot(ex, ey);
    if (L < 100) return null;
    const ux = ex / L, uy = ey / L, vx = -uy, vy = ux;
    return {
      t1, t2, L, w, bearing: Math.atan2(ux, uy) / DEG, disp1: 0, disp2: 0, dispKnown1: false, dispKnown2: false,
      toLL: (s, x) => proj.inv(ux * s + vx * x, uy * s + vy * x),
      toSX: (lat, lon) => { const [x, y] = proj.fwd(lat, lon); return [x * ux + y * uy, x * vx + y * vy]; },
    };
  }

  // Terrain height grid along the runway (sampled once, reused for every rebuild)
  async function runwayGrid(geo) {
    const ds = 25, ext = 1060, s0 = -ext;
    const rows = Math.ceil((geo.L + 2 * ext) / ds) + 1;
    const hw = geo.w / 2;
    const xs = [-130, -75, -(hw + 8), 0, hw + 8, 75, 130];
    const pts = [];
    for (let r = 0; r < rows; r++) for (const x of xs) { const [lat, lon] = geo.toLL(s0 + r * ds, x); pts.push({ lat, lon }); }
    if (!(await sampleHeights(pts))) return null;
    const H = pts.map(p => p.h), n = xs.length;
    return {
      at(s, x) {
        const fr = Math.max(0, Math.min(rows - 1, (s - s0) / ds));
        const r0 = Math.min(rows - 2, Math.floor(fr)), tr = fr - r0;
        let c0 = 0;
        while (c0 < n - 2 && x > xs[c0 + 1]) c0++;
        const tc = clamp01((x - xs[c0]) / (xs[c0 + 1] - xs[c0]));
        const h = (r, c) => H[r * n + c];
        const a = h(r0, c0) + (h(r0, c0 + 1) - h(r0, c0)) * tc;
        const b = h(r0 + 1, c0) + (h(r0 + 1, c0 + 1) - h(r0 + 1, c0)) * tc;
        return a + (b - a) * tr;
      },
    };
  }

  const rwyState = new Map(); // id -> { r, status, geo, grid, colls, papis }

  function onAnyRunway(lat, lon, margin) {
    for (const st of rwyState.values()) {
      const g = st.geo;
      if (!g) continue;
      const [s, x] = g.toSX(lat, lon);
      if (s > -margin && s < g.L + margin && Math.abs(x) < g.w / 2 + margin) return true;
    }
    return false;
  }

  function taxiRunwayKey(st) {
    if (!st.bbox) return '';
    const [a, b, c, d] = st.bbox, m = 0.03;
    const ids = [];
    for (const [id, rs] of rwyState) {
      if (!rs.geo) continue;
      for (const t of [rs.geo.t1, rs.geo.t2]) {
        if (t[0] > a - m && t[0] < b + m && t[1] > c - m && t[1] < d + m) { ids.push(id + ':' + rs.source); break; }
      }
    }
    return ids.sort().join('|');
  }

  async function runwayFinish(id, st, geo, source) {
    const grid = CONFIG.runway.heightMode === 'sample' ? await runwayGrid(geo) : null;
    if (CONFIG.runway.heightMode === 'sample' && !grid) log(id, ': terrain sampling not available, clamp mode');
    if (rwyState.get(id) !== st) return false;
    st.geo = geo; st.grid = grid; st.source = source;
    st.status = 'ready';
    runwayRender(st);
    return true;
  }

  async function runwayPrepare(id, st) {
    const geo = runwayGeo(st.r);
    if (!geo) { st.status = 'error'; log('No thresholds for', id); return; }
    if (!(await runwayFinish(id, st, geo, 'geofs'))) return;
    if (!CONFIG.osm.enabled) return;

    // OurAirports (fast) and OpenStreetMap (exact) in parallel
    const oaP = oaDisplacement(st.r.icao, geo).catch(() => null);
    const osmP = CONFIG.osm.runways ? runwayGeoFromOsm(geo).catch(() => null) : Promise.resolve(null);

    const oa = await oaP;
    if (rwyState.get(id) !== st) return;
    let osmDone = false;
    osmP.then(() => { osmDone = true; });
    await Promise.resolve();
    if (oa && (oa[0] || oa[1]) && !osmDone && st.source !== 'osm') {
      const g = Object.assign({}, geo, { disp1: oa[0], disp2: oa[1] });
      dbg(id, 'OurAirports displaced', oa[0].toFixed(0), oa[1].toFixed(0));
      await runwayFinish(id, st, g, 'geofs+oa');
    }

    const g2 = await osmP;
    if (!g2 || rwyState.get(id) !== st) return;
    if (oa) {
      if (!g2.dispKnown1) g2.disp1 = oa[0];
      if (!g2.dispKnown2) g2.disp2 = oa[1];
    }
    dbg(id, 'OSM L', g2.L.toFixed(0), 'displaced', g2.disp1.toFixed(0), g2.disp2.toFixed(0));
    await runwayFinish(id, st, g2, 'osm');
  }

  // Crisp dot textures for far lights (bright core, short glow)
  const farTexCache = {};
  function farTexture(kind) {
    if (farTexCache[kind]) return farTexCache[kind];
    const col = ({ white: '255,232,200', yellow: '255,205,80', red: '255,45,30', green: '60,255,140', blue: '90,150,255' })[kind] || '255,255,255';
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.2, `rgba(${col},1)`);
    grd.addColorStop(0.45, `rgba(${col},0.5)`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    return (farTexCache[kind] = c.toDataURL());
  }

  function farInclude(p, cfg) {
    if (p.role === 'edge') return p.idx % Math.max(1, Math.round(cfg.farEdgeEvery || 2)) === 0 || cfg.edgeSpacing >= 30; // far away close spacing merges into a bar
    if (p.role === 'tdz') return p.idx === 1 || cfg.tdzLights < 2;
    return true;
  }

  function runwayRender(st) {
    runwayCleanup(st);
    const cfg = CONFIG.runway;
    if (!cfg.enabled || !st.geo) return;
    const geo = st.geo, grid = st.grid, mode = grid ? 'sample' : 'clamp';
    const layout = runwayLayout(geo.L, geo.w, cfg, geo.disp1 || 0, geo.disp2 || 0);
    const place = p => { const [lat, lon] = geo.toLL(p.s, p.x); p.lat = lat; p.lon = lon; if (grid) p.h = grid.at(p.s, p.x); };
    layout.lights.forEach(place);
    layout.papis.forEach(place);

    const tpl = lightsUrlTemplate();
    const img = n => tpl.replace('__N__', n);
    const imgs = { white: img('runwaywhite'), yellow: img('runwaywhite'), red: img('runwayred'), green: img('runwaygreen') };

    const colls = { all: newCollection(), d1: newCollection(), d2: newCollection(), n: newCollection(), papi: newCollection() };
    const farColls = { all: newCollection(), d1: newCollection(), d2: newCollection(), n: newCollection() };
    for (const c of Object.values(farColls)) { c._alfMul = 0; c.show = false; }
    const { opts, base } = lightOpts(cfg, 'runway');
    const yellow = new Cesium.Color(1, 0.82, 0.25, 1);
    const far = CONFIG.perspective.enabled && cfg.farEnabled;
    let farOpts = null;
    const b0 = Math.max(50, cfg.farSwitch - cfg.farBand / 2), b1 = cfg.farSwitch + cfg.farBand / 2;
    // near set: normal distance behaviour; when the runway is active it cross-fades into the far set
    st.nearNormal = { t: opts.translucencyByDistance, d: opts.distanceDisplayCondition };
    st.nearCross = { t: new Cesium.NearFarScalar(b0, 1.0, b1, 0.0), d: new Cesium.DistanceDisplayCondition(0, b1) };
    st.nearMode = 'normal';
    if (far) {
      const k = cfg.farSize / 64;
      farOpts = {
        sizeInMeters: false,
        scaleByDistance: new Cesium.NearFarScalar(b0, cfg.farNearPx * k, cfg.farModeDist, cfg.farFarPx * k),
        translucencyByDistance: new Cesium.NearFarScalar(b0, 0.0, b1, 1.0),
        distanceDisplayCondition: new Cesium.DistanceDisplayCondition(b0, cfg.maxDistance),
        verticalOrigin: Cesium.VerticalOrigin.CENTER,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        eyeOffset: new Cesium.Cartesian3(0, 0, -cfg.farEyeOffset),
        disableDepthTestDistance: 0,
      };
    }
    for (const p of layout.lights) {
      const a = cfg.brightness * ((cfg.roleBrightness && cfg.roleBrightness[p.role]) ?? 1);
      const pos = positionOpts(p, mode, cfg.heightOffset);
      addFading(colls[p.grp], Object.assign({}, opts, pos, {
        image: imgs[p.kind], color: p.kind === 'yellow' ? yellow : Cesium.Color.WHITE,
        rotation: rot(), scale: base * ((cfg.roleScale && cfg.roleScale[p.role]) || 1) * jit(),
      }), a);
      if (far && farInclude(p, cfg)) {
        addFading(farColls[p.grp], Object.assign({}, farOpts, pos, {
          image: farTexture(p.kind), color: Cesium.Color.WHITE,
          scale: Math.sqrt((cfg.roleScale && cfg.roleScale[p.role]) || 1),
        }), Math.min(1, a * 1.1));
      }
    }
    for (const k of ['all', 'd1', 'd2', 'n']) fadeTargets.add(colls[k]);
    for (const c of Object.values(farColls)) fadeTargets.add(c);
    st.farColls = far ? farColls : null;
    if (!far) Object.values(farColls).forEach(removePrimitive);

    // PAPI: pixel-sized, always readable, no dusk fade
    const papiOpts = {
      scaleByDistance: new Cesium.NearFarScalar(5, cfg.papiNearScale, cfg.papiFarDist, cfg.papiFarScale),
      distanceDisplayCondition: new Cesium.DistanceDisplayCondition(0, cfg.maxDistance),
      verticalOrigin: Cesium.VerticalOrigin.CENTER, horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
      eyeOffset: new Cesium.Cartesian3(0, 0, -0.3), disableDepthTestDistance: 0, sizeInMeters: false,
    };
    st.papis = layout.papis.map(p => {
      const pos = positionOpts(p, mode, cfg.papiHeight);
      const mk = name => colls.papi.add(Object.assign({}, papiOpts, pos, { image: img(name), show: false }));
      return { lat: p.lat, lon: p.lon, h: Number.isFinite(p.h) ? p.h + cfg.papiHeight : undefined, angle: p.angle, grp: p.grp, white: mk('papiwhite'), red: mk('papired') };
    });

    st.colls = colls;
    st.count = layout.lights.length;
    st.mode = mode;
  }

  function runwayCleanup(st) {
    if (st.colls) Object.values(st.colls).forEach(removePrimitive);
    if (st.farColls) Object.values(st.farColls).forEach(removePrimitive);
    st.colls = null; st.papis = null; st.farColls = null;
  }

  function runwaySetOriginals(r, visible) {
    for (const l of r.lights || []) { const b = cesiumOf(l); if (b && b.show !== visible) b.show = visible; }
    for (const p of r.PAPIs || []) for (const box of p.lights || []) for (const k of ['white', 'red']) {
      const b = cesiumOf(box[k]);
      const c = b && b._billboardCollection;
      if (c && c.show !== visible) c.show = visible;
    }
  }

  function geofsWantsOn(r) {
    if (r.lightsOn === false || !r.lights || !r.lights.length) return false;
    const b = cesiumOf(r.lights[0]);
    const c = b && b._billboardCollection;
    return !(c && c.show === false);
  }

  function runwaySlowTick() {
    const near = geofs.runways && geofs.runways.nearRunways;
    if (!near) return;
    for (const [id, st] of rwyState) if (near[id] !== st.r) { runwayCleanup(st); rwyState.delete(id); }
    for (const id in near) {
      const r = near[id];
      if (!r) continue;
      let st = rwyState.get(id);
      if (!st) { st = { r, status: 'wait' }; rwyState.set(id, st); }
      if (st.status === 'wait') {
        st.status = 'busy';
        runwayPrepare(id, st).catch(e => { console.warn('[AirportLightsFix] runway', id, e); st.status = 'error'; });
      }
      if (CONFIG.runway.enabled && st.status === 'ready') runwaySetOriginals(r, false);
    }
  }

  function aircraftHeading() {
    const i = geofs.aircraft && geofs.aircraft.instance;
    const h = i && i.htr && i.htr[0];
    return Number.isFinite(h) ? h : Cesium.Math.toDegrees(geofs.api.viewer.scene.camera.heading);
  }

  function aircraftLatLon(scene) {
    const i = geofs.aircraft && geofs.aircraft.instance;
    const l = i && i.llaLocation;
    if (l && Number.isFinite(l[0]) && Number.isFinite(l[1])) return [l[0], l[1]];
    const c = scene.camera.positionCartographic;
    return [c.latitude / DEG, c.longitude / DEG];
  }

  // Which runway(s) are we lined up with? Aligned with our heading, close to the extended centerline.
  let activeCheck = 0;
  function pickActiveRunways(hdg, lat, lon) {
    const cands = [];
    for (const st of rwyState.values()) {
      if (!st.geo) continue;
      const d = ((hdg - st.geo.bearing) % 180 + 180) % 180;
      const ang = Math.min(d, 180 - d);
      if (ang > 25) continue;
      const [s, x] = st.geo.toSX(lat, lon);
      const along = s < 0 ? -s : (s > st.geo.L ? s - st.geo.L : 0); // distance beyond the runway ends
      if (along > 25000) continue;
      if (Math.abs(x) > 1200 + 0.15 * along) continue;
      cands.push({ st, score: Math.abs(x) + ang * 40 });
    }
    const set = new Set();
    if (!cands.length) return set;
    cands.sort((a, b) => a.score - b.score);
    const best = cands[0].st;
    for (const st of rwyState.values()) {           // the chosen runway + its parallels
      if (!st.geo) continue;
      const d = ((st.geo.bearing - best.geo.bearing) % 180 + 180) % 180;
      if (Math.min(d, 180 - d) <= 5) {
        const [, x] = best.geo.toSX(st.geo.t1[0], st.geo.t1[1]);
        if (Math.abs(x) < 3000) set.add(st);
      }
    }
    return set;
  }

  function setNearMode(st, mode) {
    if (st.nearMode === mode || !st.colls) return;
    const m = mode === 'cross' ? st.nearCross : st.nearNormal;
    for (const k of ['all', 'd1', 'd2', 'n']) {
      const c = st.colls[k];
      for (let i = 0; i < c.length; i++) { const b = c.get(i); b.translucencyByDistance = m.t; b.distanceDisplayCondition = m.d; }
    }
    st.nearMode = mode;
  }

  function runwayFastTick() {
    const cfg = CONFIG.runway;
    if (!cfg.enabled) return;
    const scene = geofs.api.viewer.scene;
    const cam = scene.camera.positionCartographic;
    const camLat = cam.latitude / DEG, camLon = cam.longitude / DEG, camH = cam.height;
    const hdg = aircraftHeading();
    const proj = makeProj(camLat, camLon);

    if (Date.now() - activeCheck > 1000) {
      activeCheck = Date.now();
      const [la, lo] = aircraftLatLon(scene);
      const act = cfg.focusActive ? pickActiveRunways(hdg, la, lo) : null;
      for (const st of rwyState.values()) st.active = cfg.focusActive ? act.has(st) : true;
    }

    for (const st of rwyState.values()) {
      if (!st.colls) continue;
      const on = CONFIG.fade.enabled ? fadeFactor > 0.005 : geofsWantsOn(st.r);
      const active = st.active !== false;
      const diff = ((hdg - st.geo.bearing) % 360 + 540) % 360 - 180;
      const dir = Math.abs(diff) <= 90 ? 'd1' : 'd2';
      st.colls.all.show = on;
      st.colls.d1.show = on && active && dir === 'd1';
      st.colls.d2.show = on && active && dir === 'd2';
      st.colls.n.show = on && !active;

      // far set: smooth fade in/out when the runway becomes (in)active
      if (st.farColls) {
        const target = on ? (active ? 1 : cfg.farSideBrightness) : 0;   // every runway, from every angle; calmer when not lined up
        const cur = st.farColls.all._alfMul;
        if (target > 0) setNearMode(st, 'cross');
        if (cur !== target) {
          const next = target > cur ? Math.min(target, cur + 0.2) : Math.max(target, cur - 0.2);
          for (const c of Object.values(st.farColls)) { c._alfMul = next; applyFade(c); }
          if (next === 0) setNearMode(st, 'normal');
        }
        const vis = st.farColls.all._alfMul > 0.001;
        st.farColls.all.show = vis;
        st.farColls.d1.show = vis && active && dir === 'd1';
        st.farColls.d2.show = vis && active && dir === 'd2';
        st.farColls.n.show = vis && !active;
      }

      st.colls.papi.show = cfg.papi && active;
      if (!cfg.papi || !st.papis || !active) continue;
      for (const p of st.papis) {
        if (p.grp !== dir) { p.white.show = false; p.red.show = false; continue; }
        let h = p.h;
        if (h === undefined) {
          const gh = scene.globe.getHeight(Cesium.Cartographic.fromDegrees(p.lon, p.lat));
          if (gh === undefined) continue;
          h = gh + cfg.papiHeight;
        }
        const [x, y] = proj.fwd(p.lat, p.lon);
        const white = Math.atan2(camH - h, Math.hypot(x, y)) / DEG > p.angle;
        if (p.white.show !== white) p.white.show = white;
        if (p.red.show === white) p.red.show = !white;
      }
    }
  }

  function runwayRerenderAll() {
    for (const st of rwyState.values()) {
      if (st.status === 'ready') runwayRender(st);
      if (!CONFIG.runway.enabled) { runwayCleanup(st); runwaySetOriginals(st.r, true); }
    }
  }

  // ===========================================================================
  // Settings (panel, Alt+L)
  // ===========================================================================
  const UI_FIELDS = [
    { section: 'Taxiways' },
    { path: 'taxi.enabled', label: 'Taxiway lights', type: 'bool' },
    { path: 'taxi.centerStraight', label: 'Green spacing, straight (m)', type: 'range', min: 3, max: 30, step: 0.5 },
    { path: 'taxi.centerCurve', label: 'Green spacing, curves (m)', type: 'range', min: 2, max: 15, step: 0.5 },
    { path: 'taxi.greenBrightness', label: 'Green brightness', type: 'range', min: 0.1, max: 2, step: 0.05 },
    { path: 'taxi.edges', label: 'Blue edge lights', type: 'select', options: ['on', 'dim', 'off'] },
    { path: 'taxi.edgeSpacing', label: 'Blue spacing (m)', type: 'range', min: 3, max: 60, step: 0.5 },
    { path: 'taxi.blueBrightness', label: 'Blue brightness', type: 'range', min: 0.1, max: 2, step: 0.05 },
    { path: 'taxi.noEdgesOnRunway', label: 'No blue on runways', type: 'bool' },
    { path: 'taxi.noEdgesOnApron', label: 'No blue on aprons / junctions', type: 'bool' },
    { path: 'taxi.size', label: 'Light size (m)', type: 'range', min: 0.2, max: 2, step: 0.05 },
    { path: 'taxi.maxDistance', label: 'Visible up to (m)', type: 'range', min: 500, max: 12000, step: 250 },
    { path: 'taxi.farEnabled', label: 'Crisp lights far away', type: 'bool' },
    { path: 'taxi.farSwitch', label: 'Crisp lights from (m)', type: 'range', min: 150, max: 2000, step: 50 },
    { path: 'taxi.farSize', label: 'Visibility far away', type: 'range', min: 0.5, max: 3, step: 0.1 },

    { section: 'Runways' },
    { path: 'runway.enabled', label: 'Runway lights', type: 'bool' },
    { path: 'runway.edgeSpacing', label: 'Edge spacing (m)', type: 'range', min: 5, max: 60, step: 1 },
    { path: 'runway.centerSpacing', label: 'Centerline spacing (m)', type: 'range', min: 7.5, max: 60, step: 2.5 },
    { path: 'runway.brightness', label: 'Brightness', type: 'range', min: 0.1, max: 1, step: 0.05 },
    { path: 'runway.size', label: 'Light size (m)', type: 'range', min: 0.3, max: 4, step: 0.1 },
    { path: 'runway.focusActive', label: 'Approach lights, PAPI & colours only on the runway I line up with', type: 'bool' },
    { path: 'runway.farEnabled', label: 'Crisp lights far away', type: 'bool' },
    { path: 'runway.farSwitch', label: 'Crisp lights from (m)', type: 'range', min: 500, max: 4000, step: 100 },
    { path: 'runway.cautionZone', label: 'Yellow edge lights last 600 m', type: 'bool' },
    { path: 'runway.farSize', label: 'Visibility far away', type: 'range', min: 0.5, max: 3, step: 0.1 },
    { path: 'runway.farSideBrightness', label: 'Other runways far away (brightness)', type: 'range', min: 0, max: 1, step: 0.05 },
    { path: 'runway.farEdgeEvery', label: 'Far away: every n-th edge light', type: 'range', min: 1, max: 6, step: 1 },
    { path: 'runway.colorCoding', label: 'Colour coding (red end / yellow caution)', type: 'bool' },
    { path: 'runway.tdz', label: 'Touchdown zone lights', type: 'bool' },
    { path: 'runway.approach', label: 'Approach lights', type: 'bool' },
    { path: 'runway.papi', label: 'PAPI', type: 'bool' },
    { path: 'runway.papiDistance', label: 'PAPI distance from threshold (m)', type: 'range', min: 150, max: 600, step: 10 },

    { section: 'General' },
    { path: 'osm.enabled', label: 'Exact positions (OpenStreetMap)', type: 'bool', reprepare: true },
    { path: 'perspective.enabled', label: 'Perspective sizing', type: 'bool' },
    { path: 'fade.enabled', label: 'Fade in at dusk / out at dawn', type: 'bool' },
  ];

  const getPath = (o, p) => p.split('.').reduce((a, k) => a && a[k], o);
  const setPath = (o, p, v) => { const ks = p.split('.'); const last = ks.pop(); ks.reduce((a, k) => a[k], o)[last] = v; };

  // ===========================================================================
  // Settings panel (Alt+L)
  // ===========================================================================
  let panel = null, statusEl = null, osmEl = null, rebuildTimer = null;
  const fieldEls = [];

  function scheduleRebuild() {
    clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => { fadeFactor = computeFade(); rebuildAll(); }, 150);
  }

  function fmtVal(f, v) {
    const s = Number(v);
    return f.step >= 1 ? String(Math.round(s)) : s.toFixed(f.step < 0.1 ? 2 : 1);
  }

  function buildPanel() {
    panel = KXV.host('kxv-alf');
    if (!panel) return;
    osmEl = document.createElement('div');
    osmEl.className = 'kx-readout';
    osmEl.style.cssText = 'margin:0 0 6px;white-space:pre-line';
    osmEl.title = 'Lights are first placed from GeoFS data, then moved to the exact OpenStreetMap positions once those are downloaded (kept for 14 days).';
    panel.appendChild(osmEl);
    if (!document.getElementById('kxv-alf-css')) {
      const st = document.createElement('style');
      st.id = 'kxv-alf-css';
      st.textContent = `
        #kxv-alf details.kxv-fold{border:1px solid rgba(255,255,255,.07);border-radius:4px;margin:0 0 5px;background:rgba(255,255,255,.015)}
        #kxv-alf details.kxv-fold>summary{padding:4px 6px;cursor:pointer;color:#8fb7d2;font-size:9px;font-weight:800;letter-spacing:.6px;text-transform:uppercase}
        #kxv-alf details.kxv-fold[open]>summary{border-bottom:1px solid rgba(255,255,255,.07)}
        #kxv-alf details.kxv-fold>.kxv-fold-body{padding:3px 6px 6px}`;
      document.head.appendChild(st);
    }
    // folding sections (state remembered), same style as the headlights panel
    const FOLD_KEY = 'alf.ui.open';
    const foldState = (() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '{}') || {}; } catch (e) { return {}; } })();
    const fold = (title, parent) => {
      const d = document.createElement('details');
      d.className = 'kxv-fold';
      d.open = !!foldState[title];
      const sm = document.createElement('summary');
      sm.textContent = title;
      d.appendChild(sm);
      const body = document.createElement('div');
      body.className = 'kxv-fold-body';
      d.appendChild(body);
      d.addEventListener('toggle', () => { foldState[title] = d.open; try { localStorage.setItem(FOLD_KEY, JSON.stringify(foldState)); } catch (e) { /* ignore */ } });
      (parent || panel).appendChild(d);
      return body;
    };
    window.__kxvAlfFold = fold;

    // Changes on short final: just the two brightness sliders
    const quick = fold('Changes on short final');
    const quickRow = (label, get, set, min, max, step, title) => {
      const row = document.createElement('div');
      row.className = 'kx-row';
      if (title) row.title = title;
      const lab = document.createElement('label');
      lab.textContent = label;
      row.appendChild(lab);
      const wrap = document.createElement('span');
      wrap.className = 'kxv-rng';
      const input = document.createElement('input');
      input.type = 'range'; input.min = min; input.max = max; input.step = step;
      const valEl = document.createElement('span');
      valEl.className = 'kx-val';
      const f = { step };
      input.oninput = () => { valEl.textContent = fmtVal(f, input.value); };
      input.onchange = () => { set(parseFloat(input.value)); save(); scheduleRebuild(); refreshPanel(); };
      wrap.appendChild(input); wrap.appendChild(valEl);
      row.appendChild(wrap);
      quick.appendChild(row);
      fieldEls.push({ f: { path: null, step, get }, input, valEl });
    };
    quickRow('Runway lights', () => CONFIG.runway.brightness, (v) => { CONFIG.runway.brightness = v; }, 0.1, 1, 0.05);
    quickRow('Taxiway lights', () => CONFIG.taxi.greenBrightness, (v) => {
      // green and blue together, keeping their ratio
      const g = CONFIG.taxi.greenBrightness || 1, ratio = (CONFIG.taxi.blueBrightness || g) / g;
      CONFIG.taxi.greenBrightness = v;
      CONFIG.taxi.blueBrightness = Math.min(2, Math.max(0.1, +(v * ratio).toFixed(2)));
    }, 0.1, 2, 0.05, 'Green centerline and blue edge lights together');

    const GROUP_OF = (p) => {
      if (p.startsWith('taxi.')) return 'Taxiway lights';
      if (/^runway\.(approach|papi|papiDistance|tdz|focusActive)$/.test(p)) return 'Approach lights, TDZ & PAPI';
      if (p.startsWith('runway.')) return 'Runway lights';
      return 'General';
    };
    const groups = {};
    for (const g of ['Taxiway lights', 'Runway lights', 'Approach lights, TDZ & PAPI', 'General']) groups[g] = fold(g);
    let n = 0;
    for (const f of UI_FIELDS) {
      if (f.section) continue;
      const row = document.createElement('div');
      row.className = 'kx-row';
      const id = 'kxv-alf-f' + (n++);
      const lab = document.createElement('label');
      lab.textContent = f.label;
      lab.htmlFor = id;
      row.appendChild(lab);
      let input, valEl = null;
      if (f.type === 'bool') {
        input = document.createElement('input');
        input.type = 'checkbox';
        input.className = 'kx-sw';
        input.onchange = () => { setPath(CONFIG, f.path, input.checked); save(); if (f.reprepare) reprepareRunways(); scheduleRebuild(); };
        row.appendChild(input);
      } else if (f.type === 'select') {
        input = document.createElement('select');
        for (const o of f.options) { const op = document.createElement('option'); op.value = o; op.textContent = o; input.appendChild(op); }
        input.onchange = () => { setPath(CONFIG, f.path, input.value); save(); scheduleRebuild(); };
        row.appendChild(input);
      } else {
        const wrap = document.createElement('span');
        wrap.className = 'kxv-rng';
        input = document.createElement('input');
        input.type = 'range'; input.min = f.min; input.max = f.max; input.step = f.step;
        valEl = document.createElement('span');
        valEl.className = 'kx-val';
        input.oninput = () => { valEl.textContent = fmtVal(f, input.value); };
        input.onchange = () => { setPath(CONFIG, f.path, parseFloat(input.value)); save(); scheduleRebuild(); };
        wrap.appendChild(input); wrap.appendChild(valEl);
        row.appendChild(wrap);
      }
      input.id = id;
      fieldEls.push({ f, input, valEl });
      groups[GROUP_OF(f.path)].appendChild(row);
    }

    const btns = document.createElement('div');
    btns.className = 'kx-grid2';
    btns.style.marginTop = '6px';
    const reset = document.createElement('button');
    reset.className = 'kx-btn';
    reset.textContent = 'RESET TO DEFAULTS';
    reset.onclick = () => {
      deepMerge(CONFIG, clone(DEFAULTS));
      try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ }
      refreshPanel(); scheduleRebuild();
    };
    const osm = document.createElement('button');
    osm.className = 'kx-btn';
    osm.textContent = 'RELOAD OSM DATA';
    osm.title = 'Forget the cached OpenStreetMap / OurAirports data and fetch it again';
    osm.onclick = () => api.clearOsmCache();
    btns.appendChild(reset); btns.appendChild(osm);
    panel.appendChild(btns);

    statusEl = document.createElement('div');
    statusEl.className = 'kx-readout';
    panel.appendChild(statusEl);
    refreshPanel();
  }

  function refreshPanel() {
    for (const { f, input, valEl } of fieldEls) {
      const v = f.get ? f.get() : getPath(CONFIG, f.path);
      if (f.type === 'bool') input.checked = !!v;
      else input.value = v;
      if (valEl) valEl.textContent = fmtVal(f, v);
    }
  }

  // OpenStreetMap state for the airport you are at
  function osmState() {
    if (!CONFIG.osm.enabled) return { txt: 'Exact positions: off (GeoFS positions)', col: '#8d949d' };
    let rw = 0, rwOsm = 0, tx = 0, txOsm = 0, txBusy = 0;
    for (const st of rwyState.values()) { if (!st.geo) continue; rw++; if (st.source === 'osm') rwOsm++; }
    for (const st of taxiState.values()) {
      if (st.status !== 'ready' || !st.items) continue;
      tx++;
      if (st.osm) txOsm++;
      else if (st.osmLoading) txBusy++;
    }
    if (!rw && !tx) return { txt: 'Exact positions: no airport nearby', col: '#8d949d' };
    const counts = `runways ${rwOsm}/${rw} · taxiway areas ${txOsm}/${tx}`;
    if (osmBusy > 0 || txBusy > 0) return { txt: 'OpenStreetMap: loading… (lights may sit beside the line for a moment)\n' + counts, col: '#e5a23c' };
    if (osmFailAt && Date.now() - osmFailAt < 120000 && rwOsm < rw) return { txt: 'OpenStreetMap not reachable: GeoFS positions (try RELOAD OSM DATA)\n' + counts, col: '#e5594f' };
    if (rwOsm === rw && txOsm === tx) return { txt: 'OpenStreetMap ✓ exact positions\n' + counts, col: '#72e4a0' };
    return { txt: 'OpenStreetMap: partly (no OSM data for some parts here)\n' + counts, col: '#cfd3d8' };
  }

  function refreshStatus() {
    if (!panel || !statusEl || !KXV.isOpen()) return;
    if (osmEl) { const o = osmState(); osmEl.textContent = o.txt; osmEl.style.color = o.col; }
    const s = api.stats();
    const sun = sunElev === null ? 'n/a' : sunElev.toFixed(1) + '°';
    const rwOsm = Object.values(s.runways).filter(r => r.source === 'osm').length;
    statusEl.textContent = `Sun ${sun} · lights ${(fadeFactor * 100).toFixed(0)}%\ntaxi tiles ${s.taxi.tiles} (OSM ${s.taxi.osmTiles}) · runways ${Object.keys(s.runways).length} (OSM ${rwOsm})`;
    statusEl.style.whiteSpace = 'pre-line';
  }

  function togglePanel() {
    if (!panel) buildPanel();
    KXV.toggle();
  }

  KXV.onOpen(() => { if (!panel) buildPanel(); refreshPanel(); refreshStatus(); });
  buildPanel();

  // ===========================================================================
  // API + start
  // ===========================================================================
  function rebuildAll() { taxiRerenderAll(); runwayRerenderAll(); }

  function reprepareRunways() {
    for (const st of rwyState.values()) { runwayCleanup(st); st.status = 'wait'; }
  }

  const api = {
    config: CONFIG,
    set(obj) { deepMerge(CONFIG, obj); save(); if (panel) refreshPanel(); scheduleRebuild(); return CONFIG; },
    reset() { deepMerge(CONFIG, clone(DEFAULTS)); try { localStorage.removeItem(STORE_KEY); } catch (e) { /* ignore */ } if (panel) refreshPanel(); scheduleRebuild(); },
    rebuild: rebuildAll,
    clearOsmCache() { osmClearCache(); for (const st of taxiState.values()) { st.osm = null; st.osmStatus = undefined; } reprepareRunways(); scheduleRebuild(); },
    togglePanel,
    stats() {
      let tt = 0, tg = 0, tf = 0;
      let to = 0;
      for (const st of taxiState.values()) if (st.status === 'ready') { tt++; tg += (st.items || []).length; tf += st.count || 0; if (st.source === 'osm') to++; }
      const rw = {};
      for (const [id, st] of rwyState) rw[id] = { status: st.status, lights: st.count || 0, mode: st.mode, source: st.source,
        displaced: st.geo ? [Math.round(st.geo.disp1), Math.round(st.geo.disp2)] : null };
      let cells = 0, drawn = 0, drawnLights = 0;
      for (const st of taxiState.values()) for (const c of st.cells || []) {
        cells++;
        if (c.near.show) { drawn++; drawnLights += c.near.length; }
        if (c.far && c.far.show) drawnLights += c.far.length;
      }
      return { taxi: { tiles: tt, osmTiles: to, geofsLights: tg, fixedLights: tf, blocks: cells, nearBlocksDrawn: drawn, lightsDrawn: drawnLights }, runways: rw, sunElevation: sunElev, fade: fadeFactor };
    },
    _geom: { taxiLayout, runwayLayout, osmTaxiLayout, polyline, makeProj, tileRect, runwayGeoFromOsm, geoFromEnds },
  };
  window.airportLightsFix = api;

  const boot = setInterval(() => {
    if (typeof Cesium === 'undefined' || !window.geofs || !geofs.api || !geofs.api.viewer) return;
    if (!geofs.airports || !geofs.airports.simple3DTileProvider || !geofs.runways) return;
    clearInterval(boot);
    fadeFactor = computeFade();
    log('ready (settings: Alt+L)');
    setInterval(taxiTick, 700);
    setInterval(runwaySlowTick, 1000);
    setInterval(runwayFastTick, 150);
    setInterval(fadeTick, 2000);
    setInterval(taxiCull, 200);
    setInterval(refreshStatus, 1000);
  }, 1000);
  })();


})();
// ==UserScript==
// @name         GeoFS Lights Lite (beacon / strobe / nav glow + headlights)
// @namespace    geofs-lights-lite
// @version      2.8.1
// @description  Realistic aircraft lighting for GeoFS 4.0: solid beacon / strobe / nav lights and per-aircraft taxi, landing and runway-turnoff headlights that light up the ground. Light cones in haze / clouds outside, from the cockpit only the lit surfaces (as in reality). In-game settings panel (Alt+H), key / joystick binds for every light group. Inspired by Ariakim-Taiyo's lightsShader.js.
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://geo-fs.com/geofs.php*
// @match        https://beta.geo-fs.com/*
// @grant        none
// @noframes
// @run-at       document-end
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '2.8.1';
  const LOG = '[LightsLite]';
  const MAX_LIGHTS = 16;
  const MAX_SPOTS = 12;          // hard cap (arrays are allocated for this many)
  const spotLimit = () => Math.max(1, Math.min(MAX_SPOTS, Math.round(Number(settings.maxSpots) || 10)));
  const SETTINGS_KEY = 'geofsLightsLite.settings.v2';
  const AIRCRAFT_KEY = 'geofsLightsLite.aircraft.v2';

  // ------------------------------------------------------------------
  // Settings
  // ------------------------------------------------------------------
  const DEFAULTS = {
    enabled: true,
    intensity: 2.5,          // everything
    dayFactor: 0.3,          // how visible the lamps themselves are in daylight
    daySurfaces: false,      // also light up surfaces in daylight (off = by day you only see the lamps)
    contrast: 0.8,           // 0 = flat grey wash, 1 = light only brightens the existing texture
    beams: true,             // light scatters in haze and clouds (visible beams, strobes flash clouds)
    haze: 0.15,              // scattering in clear air (0..1)
    cloudScatter: 1.0,       // scattering in clouds (0..2)

    // Aircraft lights (nav / beacon / strobe)
    pointIntensity: 0.75,
    range: 10,               // metres they light surfaces
    falloff: 0.05,
    halo: 0.75,              // soft bloom around a lamp
    core: 2.9,               // brightness of the solid lamp core
    lampSize: 0.1,           // physical lamp radius in metres
    strobeBoost: 0.1,
    beaconBoost: 0.9,
    navBoost: 0.2,
    nearFade: 15,            // no light on surfaces this close to the camera (cockpit interior)
    maxDistance: 8000.0,

    // Headlights
    headlightMode: 'auto',   // 'auto' / 'on' = on, 'off' = off (surface lighting by day: see daySurfaces)
    headlights: true,        // use real taxi/landing lights of addon aircraft when present
    headlightIntensity: 1.0, // multiplier on top of each aircraft's own value
    headlightGlare: 0.5,
    maxSpots: 10,            // max. headlight beams drawn at once (more = a bit slower)
    types: {
      taxi:    { color: '#fff1d6', intensity: 1.0, coneInner: 10, coneOuter: 24, range: 250, falloff: 0.0004, tilt: -6 },
      landing: { color: '#f4f7ff', intensity: 1.0, coneInner: 4,  coneOuter: 11, range: 700, falloff: 0.0001, tilt: -1.5 },
      takeoff: { color: '#f4f7ff', intensity: 1.0, coneInner: 4,  coneOuter: 11, range: 700, falloff: 0.0001, tilt: -1.5 },
      turnoff: { color: '#fff4e2', intensity: 0.8, coneInner: 12, coneOuter: 28, range: 160, falloff: 0.0008, tilt: -3 },
    },

    // Light switches (Alt+H panel or your own key / joystick binds)
    switches: { taxi: true, landing: true, takeoff: true, turnoff: true, nav: true, beacon: true, strobe: true },
    gearLogic: true,         // lamps mounted on the gear go out when the gear is retracted
    binds: {},               // { landing: { kind: 'key', code: 'KeyJ', alt, ctrl, shift } | { kind: 'pad', id, button } }
    toasts: true,            // short on-screen message when a light is switched

    pitchSign: -1,           // htr fallback (GeoFS 4.0: negative htr[1] = nose up)
    rollSign: -1,            // htr fallback (measured: negative htr[2] = right wing down)
    headingOffset: 0,        // fallback only
    perAircraft: {},         // live per-aircraft edits; saved with saveAircraft()
    uiKey: 'KeyH',           // Alt+H: settings panel
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));
  function deepMerge(target, src) {
    if (!src || typeof src !== 'object') return target;
    for (const k of Object.keys(src)) {
      if (src[k] && typeof src[k] === 'object' && !Array.isArray(src[k]) && target[k] && typeof target[k] === 'object') deepMerge(target[k], src[k]);
      else target[k] = src[k];
    }
    return target;
  }
  function loadJSON(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function saveJSON(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) {} }

  const INTERNAL_KEYS = ['pitchSign', 'rollSign', 'headingOffset', 'perAircraft', 'enabled', 'toggleKey'];
  const stored = loadJSON(SETTINGS_KEY) || {};
  for (const k of INTERNAL_KEYS) delete stored[k];
  const settings = deepMerge(clone(DEFAULTS), stored);
  settings.perAircraft = {};
  settings.enabled = true;
  if (settings.headlightMode === 'on') settings.headlightMode = 'auto';   // 'on' and 'auto' are the same since 2.7

  let saveTimer = null;
  function persistSettings() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const s = clone(settings);
      for (const k of INTERNAL_KEYS) delete s[k];
      saveJSON(SETTINGS_KEY, s);
    }, 300);
  }

  if (window.geofsLightsLite && typeof window.geofsLightsLite.destroy === 'function') {
    try { window.geofsLightsLite.destroy(); } catch (e) {}
  }

  // ------------------------------------------------------------------
  // Keys: Alt+H (panel), swallowed so GeoFS never sees it (capture phase on window)
  // ------------------------------------------------------------------
  const swallowed = new Set();
  function isOurCombo(e) {
    return e.altKey && !e.ctrlKey && !e.metaKey && e.code === settings.uiKey;
  }
  function isTyping(t) {
    if (!t) return false;
    const tag = (t.tagName || '').toLowerCase();
    return tag === 'input' || tag === 'textarea' || tag === 'select' || t.isContentEditable;
  }
  function stopKey(e) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); swallowed.add(e.code); }
  function onKeyDown(e) {
    // Waiting for a key to bind?
    if (listening) {
      if (['ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight', 'ControlLeft', 'ControlRight', 'MetaLeft', 'MetaRight'].includes(e.code)) return;
      stopKey(e);
      if (e.code !== 'Escape') {
        settings.binds[listening] = { kind: 'key', code: e.code, alt: e.altKey, ctrl: e.ctrlKey, shift: e.shiftKey };
        persistSettings();
      }
      listening = null;
      renderBinds();
      return;
    }
    if (!isOurCombo(e)) {
      if (isTyping(e.target)) return;
      for (const name of Object.keys(settings.binds || {})) {
        const b = settings.binds[name];
        if (b && b.kind === 'key' && b.code === e.code && !!b.alt === e.altKey && !!b.ctrl === e.ctrlKey && !!b.shift === e.shiftKey) {
          stopKey(e);
          if (!e.repeat) toggleSwitch(name);
          return;
        }
      }
      return;
    }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    swallowed.add(e.code);
    if (e.repeat) return;
    api.toggleUI();
  }
  function onKeyUpOrPress(e) {
    if (swallowed.has(e.code) || isOurCombo(e)) {
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (e.type === 'keyup') swallowed.delete(e.code);
    }
  }
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('keyup', onKeyUpOrPress, true);
  window.addEventListener('keypress', onKeyUpOrPress, true);

  // ------------------------------------------------------------------
  // Light switches, binds, on-screen messages, joystick buttons
  // ------------------------------------------------------------------
  const ACTIONS = {
    landing: 'Landing lights', takeoff: 'Takeoff lights', taxi: 'Taxi lights', turnoff: 'Turnoff lights',
    nav: 'Nav lights', beacon: 'Beacon', strobe: 'Strobes', headlights: 'All headlights', coldDark: 'Cold & dark',
  };
  let listening = null;          // action name waiting for a key / button
  let toastTimer = null;

  function toast(msg) {
    if (!settings.toasts || !document.body) return;
    let t = document.getElementById('lls-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'lls-toast';
      t.style.cssText = 'position:fixed;top:64px;left:50%;transform:translateX(-50%);z-index:100001;pointer-events:none;' +
        'background:rgba(16,18,24,.88);color:#eef1f6;font:600 14px system-ui,-apple-system,Segoe UI,sans-serif;' +
        'padding:8px 16px;border-radius:8px;border:1px solid #2c313c;box-shadow:0 6px 20px rgba(0,0,0,.4);' +
        'transition:opacity .6s ease;opacity:0';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.style.transition = 'none';
    t.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.style.transition = 'opacity .6s ease'; t.style.opacity = '0'; }, 2000);
  }

  function toggleSwitch(name) {
    const sw = settings.switches;
    let on;
    if (name === 'coldDark') {
      for (const k of Object.keys(sw)) sw[k] = false;
      toast('Cold & dark: all lights off');
      persistSettings();
      refreshers.forEach((f) => f());
      return;
    }
    if (name === 'headlights') {
      on = !(sw.taxi || sw.landing || sw.takeoff || sw.turnoff);
      sw.taxi = sw.landing = sw.takeoff = sw.turnoff = on;
    } else {
      on = sw[name] = !(sw[name] !== false);
    }
    toast((ACTIONS[name] || name) + (on ? ' on' : ' off'));
    persistSettings();
    refreshers.forEach((f) => f());
  }

  function bindLabel(b) {
    if (!b) return '—';
    if (b.kind === 'key') {
      return (b.ctrl ? 'Ctrl+' : '') + (b.alt ? 'Alt+' : '') + (b.shift ? 'Shift+' : '') +
        String(b.code).replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');
    }
    const short = String(b.id || 'joystick').replace(/\s*\(.*$/, '').slice(0, 18);
    return short + ' · button ' + (b.button + 1);
  }

  const padPrev = {};
  let padTimer = null;
  function pollPads() {
    let pads = [];
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return; }
    for (const gp of pads) {
      if (!gp) continue;
      const prev = padPrev[gp.index] || (padPrev[gp.index] = []);
      gp.buttons.forEach((b, i) => {
        const pressed = !!(b && (b.pressed || b.value > 0.5));
        if (pressed && !prev[i]) onPadButton(gp, i);
        prev[i] = pressed;
      });
    }
  }
  function onPadButton(gp, i) {
    if (listening) {
      settings.binds[listening] = { kind: 'pad', id: gp.id, button: i };
      listening = null;
      persistSettings();
      renderBinds();
      return;
    }
    for (const name of Object.keys(settings.binds || {})) {
      const b = settings.binds[name];
      if (b && b.kind === 'pad' && b.button === i && (!b.id || b.id === gp.id)) toggleSwitch(name);
    }
  }
  padTimer = setInterval(pollPads, 40);

  let renderBinds = () => {};

  // ------------------------------------------------------------------
  // Shader
  // ------------------------------------------------------------------
  const SHADER_MODERN = `
    uniform sampler2D colorTexture;
    uniform sampler2D depthTexture;
    in vec2 v_textureCoordinates;

    #define MAX_LIGHTS ${MAX_LIGHTS}
    #define MAX_SPOTS __MAX_SPOTS__
    uniform vec4 u_lightPosEC[MAX_LIGHTS];   // xyz eye position, w strength
    uniform vec3 u_lightColor[MAX_LIGHTS];
    uniform int u_count;
    uniform vec4 u_spotPosEC[MAX_SPOTS];     // xyz eye position, w strength
    uniform vec3 u_spotDirEC[MAX_SPOTS];
    uniform vec4 u_spotCone[MAX_SPOTS];      // x cos(inner), y cos(outer), z range, w falloff
    uniform vec3 u_spotColor[MAX_SPOTS];
    uniform int u_spotCount;
    uniform float u_logDepth;
    uniform float u_intensity;
    uniform float u_range;
    uniform float u_falloff;
    uniform float u_halo;
    uniform float u_core;
    uniform float u_lampSize;
    uniform float u_pixelAngle;
    uniform float u_spotGlare;
    uniform float u_dayFactor;               // lamp (source) visibility in daylight
    uniform float u_daySpill;                // surface lighting in daylight (0 = sources only by day)
    uniform float u_texGain;                 // extra light on markings (paint) that are clearly brighter than their surroundings
    uniform float u_fill;                    // neutral base illumination
    uniform float u_haze;                    // light scattering in clear air (visible beams)
    uniform float u_cloud;                   // light scattering in clouds
    uniform float u_nearFade;

    vec3 rayAt(vec2 uv) {
      vec4 n = czm_inverseProjection * vec4(uv * 2.0 - 1.0, -1.0, 1.0);
      return normalize(n.xyz / n.w);
    }

    // Eye-space surface position at uv; w = 0 for sky
    vec4 surfaceAt(vec2 uv) {
      float raw = czm_unpackDepth(texture(depthTexture, uv));
      if (raw >= 0.9999999) return vec4(0.0);
      vec3 p;
      if (u_logDepth > 0.5) {
        float zLin = pow(2.0, raw * czm_log2FarDepthFromNearPlusOne) - 1.0 + czm_currentFrustum.x;
        vec3 r = rayAt(uv);
        p = r * (zLin / max(-r.z, 1e-4));
      } else {
        float d = czm_readDepth(depthTexture, uv);
        vec4 e = czm_windowToEyeCoordinates(uv * czm_viewport.zw + czm_viewport.xy, d);
        p = e.xyz / e.w;
      }
      if (length(p) > 500000.0) return vec4(0.0);
      return vec4(p, 1.0);
    }

    // Normal from the depth buffer using the smaller of the left/right and up/down differences, so pixels
    // at an edge (e.g. the windscreen frame against the outside) don't get a garbage normal.
    vec3 normalAt(vec2 uv, vec3 p) {
      vec2 px = 1.0 / czm_viewport.zw;
      vec4 r = surfaceAt(uv + vec2(px.x, 0.0));
      vec4 l = surfaceAt(uv - vec2(px.x, 0.0));
      vec4 t = surfaceAt(uv + vec2(0.0, px.y));
      vec4 b = surfaceAt(uv - vec2(0.0, px.y));
      vec3 dx1 = r.xyz - p;
      vec3 dx2 = p - l.xyz;
      vec3 dy1 = t.xyz - p;
      vec3 dy2 = p - b.xyz;
      vec3 dx = (r.w < 0.5) ? dx2 : (l.w < 0.5) ? dx1 : (dot(dx1, dx1) < dot(dx2, dx2) ? dx1 : dx2);
      vec3 dy = (t.w < 0.5) ? dy2 : (b.w < 0.5) ? dy1 : (dot(dy1, dy1) < dot(dy2, dy2) ? dy1 : dy2);
      vec3 n = cross(dx, dy);
      float len = length(n);
      if (len < 1e-8) return -normalize(p);
      n /= len;
      if (dot(n, -p) < 0.0) n = -n;
      return n;
    }

    // Is the lamp itself hidden behind geometry (fuselage, wing)? Tested at the lamp's own pixel.
    float lampVisibility(vec3 L) {
      vec4 clip = czm_projection * vec4(L, 1.0);
      if (clip.w <= 0.0) return 0.0;
      vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 1.0;
      float dl = length(L);
      float bias = 0.35 + dl * 0.002;
      vec2 px = 1.5 / czm_viewport.zw;
      float v = 0.0;
      vec4 s;
      s = surfaceAt(uv);                     v += (s.w < 0.5 || length(s.xyz) > dl - bias) ? 1.0 : 0.0;
      s = surfaceAt(uv + vec2(px.x, 0.0));   v += (s.w < 0.5 || length(s.xyz) > dl - bias) ? 1.0 : 0.0;
      s = surfaceAt(uv - vec2(px.x, 0.0));   v += (s.w < 0.5 || length(s.xyz) > dl - bias) ? 1.0 : 0.0;
      s = surfaceAt(uv + vec2(0.0, px.y));   v += (s.w < 0.5 || length(s.xyz) > dl - bias) ? 1.0 : 0.0;
      s = surfaceAt(uv - vec2(0.0, px.y));   v += (s.w < 0.5 || length(s.xyz) > dl - bias) ? 1.0 : 0.0;
      return v / 5.0;
    }

    // Solid lamp core + bloom. Size is physical up close and ~1 pixel far away, so distant
    // aircraft show crisp points instead of big lanterns.
    vec3 lampGlow(vec3 L, vec3 c, float sizeM, float bloomK, vec3 rayDir) {
      float t = dot(L, rayDir);
      if (t <= 0.3) return vec3(0.0);
      float ang = length(L - rayDir * t) / t;
      if (ang > 0.25) return vec3(0.0);
      float r = max(sizeM / t, u_pixelAngle * 1.2);
      float x = ang / r;
      float maxX = mix(14.0, 5.0, clamp(t / 800.0, 0.0, 1.0));
      if (x > maxX) return vec3(0.0);
      float vis = lampVisibility(L);
      if (vis <= 0.0) return vec3(0.0);
      float farK = 1.0 / (1.0 + t / 350.0);
      float core = 1.0 - smoothstep(0.65, 1.0, x);
      float bloom = (exp(-x * x * 0.3) * 0.6 + 0.35 / (1.0 + x * x * 0.2)) * (1.0 - smoothstep(maxX * 0.65, maxX, x));
      float peak = max(c.r, max(c.g, c.b));
      vec3 coreCol = mix(c, vec3(peak), 0.55);
      return vis * (coreCol * core * u_core + c * bloom * bloomK * farK);
    }

    void main() {
      vec4 color = texture(colorTexture, v_textureCoordinates);
      if (u_count <= 0 && u_spotCount <= 0) { out_FragColor = color; return; }

      vec3 rayDir = rayAt(v_textureCoordinates);
      vec4 surf = surfaceAt(v_textureCoordinates);
      bool sky = surf.w < 0.5;
      vec3 posEC = surf.xyz;

      vec3 n = sky ? -rayDir : normalAt(v_textureCoordinates, posEC);

      vec3 upEC = normalize(czm_viewRotation * normalize(czm_viewerPositionWC));
      float sunElev = dot(normalize(czm_sunDirectionEC), upEC);
      float night = 1.0 - smoothstep(-0.08, 0.12, sunElev);
      float spillK = mix(u_daySpill, 1.0, night);   // surfaces + beams
      float glowK = mix(u_dayFactor, 1.0, night);   // the lamps themselves

      float range2 = u_range * u_range;
      float surfDist = sky ? 1.0e9 : length(posEC);
      float nearK = sky ? 0.0 : smoothstep(u_nearFade * 0.5, u_nearFade, surfDist);

      // Scattering medium along this view ray: thin haze everywhere, much denser where the
      // pixel shows cloud (sky pixels that are not dark night sky).
      float lumaC = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
      float cloudiness = sky ? smoothstep(0.035, 0.22, lumaC) : 0.0;
      float density = u_haze + u_cloud * cloudiness;
      float rayEnd = min(surfDist, 2500.0);

      vec3 spill = vec3(0.0);   // light falling on surfaces
      vec3 glow = vec3(0.0);    // the lamps themselves
      vec3 scat = vec3(0.0);    // light scattered in haze / cloud (beams)

      // --- Aircraft lights: beacon / strobe / nav ---
      for (int i = 0; i < MAX_LIGHTS; i++) {
        if (i >= u_count) break;
        vec4 L = u_lightPosEC[i];
        if (L.w <= 0.0) continue;
        vec3 c = u_lightColor[i] * L.w;
        if (!sky) {
          vec3 d = L.xyz - posEC;
          float dist2 = dot(d, d);
          if (dist2 < range2) {
            float att = 1.0 / (1.0 + dist2 * u_falloff);
            float edge = 1.0 - smoothstep(0.4 * range2, range2, dist2);
            // only surfaces that face the lamp (no light through wings / fuselage)
            float ndl = clamp(dot(n, d * inversesqrt(dist2 + 0.0001)) * 0.9 + 0.1, 0.0, 1.0);
            spill += c * att * edge * ndl * nearK;
          }
        }
        glow += lampGlow(L.xyz, c, u_lampSize, u_halo, rayDir);
        // Point light in a medium: analytic integral of 1/d^2 along the view ray
        if (density > 0.0) {
          float t0 = dot(L.xyz, rayDir);
          float h = max(length(L.xyz - rayDir * t0), 0.4);
          float I = (atan((rayEnd - t0) / h) - atan(-t0 / h)) / h;
          scat += c * I * density * 0.6;
        }
      }

      // --- Headlights: taxi / landing / takeoff / turnoff ---
      for (int j = 0; j < MAX_SPOTS; j++) {
        if (j >= u_spotCount) break;
        vec4 S = u_spotPosEC[j];
        if (S.w <= 0.0) continue;
        vec3 D = u_spotDirEC[j];
        vec4 K = u_spotCone[j];
        vec3 c = u_spotColor[j] * S.w;
        if (!sky) {
          vec3 d = posEC - S.xyz;
          float dist = length(d);
          if (dist > 0.5 && dist < K.z) {
            vec3 dn = d / dist;
            float cone = smoothstep(K.y, K.x, dot(dn, D));
            if (cone > 0.0) {
              float att = 1.0 / (1.0 + dist * dist * K.w);
              float edge = 1.0 - smoothstep(0.6 * K.z, K.z, dist);
              float ndl = max(dot(n, -dn), 0.0);
              spill += c * cone * att * edge * ndl * nearK;
            }
          }
        }
        float tl = max(length(S.xyz), 0.001);
        float facing = max(smoothstep(K.y, 1.0, dot(-S.xyz / tl, D)), 0.06);
        glow += lampGlow(S.xyz, c * facing, u_lampSize * 1.3, u_spotGlare, rayDir);
        // Beam in a medium: march the view ray through the cone (12 steps, nearest 600 m)
        if (density > 0.0) {
          float len = min(rayEnd, min(K.z, 600.0));
          float stepL = len / 12.0;
          float acc = 0.0;
          // per-pixel offset (interleaved gradient noise) so the 12 steps don't show as stripes
          float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          for (int k = 0; k < 12; k++) {
            vec3 q = rayDir * ((float(k) + jit) * stepL) - S.xyz;
            float dq = length(q);
            if (dq < 0.3) continue;
            float cone = smoothstep(K.y, K.x, dot(q / dq, D));
            acc += cone / (1.0 + dq * dq * K.w * 4.0);
          }
          scat += c * acc * stepL * density * 0.02;
        }
      }

      spill *= u_intensity * spillK;
      glow *= u_intensity * glowK;
      scat *= u_intensity * spillK;

      // Light the surface. Multiplying the (nearly black, 8-bit) night colour directly blows tiny
      // colour noise in the texture up into blotches, so instead: a neutral base light with only a
      // mild texture variation, plus extra light on markings that are clearly brighter than their
      // surroundings (centreline, edge lines, runway numbers).
      vec3 base = color.rgb;
      vec3 lit = vec3(0.0);
      if (max(spill.r, max(spill.g, spill.b)) > 0.0005) {
        vec3 W = vec3(0.2126, 0.7152, 0.0722);
        vec2 o = 6.0 / czm_viewport.zw;
        float lum = dot(base, W);
        float mean = (lum
          + dot(texture(colorTexture, v_textureCoordinates + vec2(o.x, 0.0)).rgb, W)
          + dot(texture(colorTexture, v_textureCoordinates - vec2(o.x, 0.0)).rgb, W)
          + dot(texture(colorTexture, v_textureCoordinates + vec2(0.0, o.y)).rgb, W)
          + dot(texture(colorTexture, v_textureCoordinates - vec2(0.0, o.y)).rgb, W)) / 5.0;
        float rel = lum / max(mean, 0.004);
        float texMod = clamp(mix(1.0, rel, 0.35), 0.75, 1.35);
        float paint = smoothstep(1.2, 2.0, rel) * smoothstep(0.008, 0.03, lum - mean);
        lit = spill * (u_fill * texMod + u_texGain * paint);
        lit = lit / (1.0 + 0.45 * lit);
      }

      vec3 add = lit + glow + scat;
    #ifdef HAS_ISNAN
      if (any(isnan(add)) || any(isinf(add))) add = vec3(0.0);
    #else
      if (!(add.x == add.x && add.y == add.y && add.z == add.z)) add = vec3(0.0);
    #endif
      add = max(add, vec3(0.0));
      vec3 extra = glow + scat;
      extra = extra / (1.0 + 0.2 * extra);
      vec3 outc = base + max(lit, vec3(0.0)) + max(extra, vec3(0.0));
      if (!(outc.x == outc.x && outc.y == outc.y && outc.z == outc.z)) outc = base;
      out_FragColor = vec4(outc, color.a);
    }
  `;

  function buildShader(modern) {
    const src = SHADER_MODERN.replace('__MAX_SPOTS__', String(spotLimit()));
    if (modern) return '#define HAS_ISNAN\n' + src;
    return src
      .replace(/\bin vec2 v_textureCoordinates/, 'varying vec2 v_textureCoordinates')
      .replace(/\btexture\(/g, 'texture2D(')
      .replace(/\bout_FragColor\b/g, 'gl_FragColor');
  }

  function cesiumIsModern() {
    const v = String((window.Cesium && Cesium.VERSION) || '0');
    const m = v.match(/^(\d+)\.(\d+)/);
    if (!m) return true;
    return Number(m[1]) > 1 || Number(m[2]) >= 102;
  }

  // ------------------------------------------------------------------
  // Aircraft lights discovery
  // ------------------------------------------------------------------
  const COLORS = {
    red:    [1.0, 0.12, 0.08],
    green:  [0.15, 1.0, 0.3],
    white:  [1.0, 0.95, 0.88],
    yellow: [1.0, 0.72, 0.25],
    amber:  [1.0, 0.65, 0.2],
    orange: [1.0, 0.55, 0.15],
    blue:   [0.3, 0.5, 1.0],
  };
  const HEADLIGHT_RE = /landing|taxi|ldg|take.?off|turnoff|runway.?turn|headlight|spot/;

  function isWorldVec(p) {
    return p && typeof p.x === 'number' && typeof p.y === 'number' && typeof p.z === 'number' &&
      Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z) > 1e5;
  }

  function findPrimitive(obj, depth, seen) {
    if (!obj || typeof obj !== 'object' || depth > 4 || seen.has(obj)) return null;
    seen.add(obj);
    try {
      if ('show' in obj && (isWorldVec(obj._actualPosition) || isWorldVec(obj.position))) return obj;
    } catch (e) {}
    for (const k of ['lightBillboard', '_billboard', 'billboard', 'primitive', '_primitive', 'point', '_point', 'glow']) {
      let child;
      try { child = obj[k]; } catch (e) { continue; }
      const r = findPrimitive(child, depth + 1, seen);
      if (r) return r;
    }
    return null;
  }

  function describe(light, prim) {
    const parts = [];
    for (const k of ['color', 'light', 'name', 'type', 'id']) if (typeof light[k] === 'string') parts.push(light[k]);
    try { if (prim && typeof prim._imageId === 'string') parts.push(prim._imageId); } catch (e) {}
    try { if (light.animations) parts.push(JSON.stringify(light.animations).slice(0, 400)); } catch (e) {}
    return parts.join(' ').toLowerCase();
  }

  function classify(light, prim) {
    const s = describe(light, prim);
    if (HEADLIGHT_RE.test(s)) {
      return { kind: 'spot', type: /turnoff|runway.?turn/.test(s) ? 'turnoff' : /taxi/.test(s) ? 'taxi' : /take.?off/.test(s) ? 'takeoff' : 'landing' };
    }
    let color = COLORS.white;
    for (const name of Object.keys(COLORS)) if (s.includes(name)) { color = COLORS[name]; break; }
    // GeoFS uses "strobered" for the red anti-collision beacons (top / belly) and "strobewhite" for real strobes
    let group = 'nav';
    if (s.includes('beacon') || (s.includes('strobe') && color === COLORS.red)) group = 'beacon';
    else if (s.includes('strobe')) group = 'strobe';
    return { kind: 'point', color, group };
  }

  let lightList = [];   // [{ prim, color, pointKind }]
  let spotList = [];    // [{ prim, type }]
  let lastLightsRef = null, lastScan = 0, warnedNoLights = false;

  function rescanLights(now) {
    const inst = window.geofs && geofs.aircraft && geofs.aircraft.instance;
    const lights = inst && inst.lights;
    if (lights === lastLightsRef && now - lastScan < 2000) return;
    lastLightsRef = lights;
    lastScan = now;
    const points = [], spots = [];
    if (lights) {
      const arr = Array.isArray(lights) ? lights : Object.values(lights);
      for (const l of arr) {
        if (!l || typeof l !== 'object') continue;
        const prim = findPrimitive(l, 0, new Set());
        if (!prim) continue;
        const c = classify(l, prim);
        if (c.kind === 'spot') { if (spots.length < spotLimit()) spots.push({ prim, type: c.type }); }
        else if (points.length < MAX_LIGHTS) points.push({ light: l, prim, color: c.color, group: c.group, animOn: false, hiddenByUs: false });
      }
    }
    restoreHidden(lightList.filter((L) => !points.some((P) => P.prim === L.prim)));
    lightList = points;
    spotList = spots;
    if (!points.length && !spots.length && lights && Object.keys(lights).length && !warnedNoLights) {
      warnedNoLights = true;
      console.warn(LOG, 'aircraft has lights, but no positions found (GeoFS internals may have changed).');
    }
  }

  function boostFor(group) {
    return group === 'strobe' ? settings.strobeBoost : group === 'beacon' ? settings.beaconBoost : settings.navBoost;
  }

  // GeoFS' own on/off state of a light (its "show" animation: night / strobe / strobe2)
  function animStateOf(L) {
    try {
      const anims = L.light && L.light.animations;
      if (Array.isArray(anims)) {
        for (const a of anims) if (a && a.type === 'show' && typeof a.currentValue === 'number') return a.currentValue > 0;
      }
    } catch (e) {}
    return null;
  }

  // Runs every frame before drawing: remember what GeoFS wants, then hide GeoFS' own billboards
  // for groups the user switched off (nav / beacon / strobe).
  function enforceSwitches() {
    try { rescanLights(performance.now()); } catch (e) { return; }
    for (const L of lightList) {
      const p = L.prim;
      let st = animStateOf(L);
      if (st === null) {
        if (!L.hiddenByUs) { try { st = !!p.show; } catch (e) { st = false; } }
        else st = L.animOn;
      }
      L.animOn = st;
      const want = settings.switches[L.group] !== false;
      try {
        if (!want) { if (p.show) p.show = false; L.hiddenByUs = true; }
        else if (L.hiddenByUs) { p.show = st; L.hiddenByUs = false; }
      } catch (e) {}
    }
  }

  function restoreHidden(list) {
    for (const L of list || lightList) {
      if (!L.hiddenByUs) continue;
      try { L.prim.show = L.animOn; } catch (e) {}
      L.hiddenByUs = false;
    }
  }

  // ------------------------------------------------------------------
  // Aircraft frame (GeoFS 4.0: model +Y forward, +Z up, +X right — measured)
  // ------------------------------------------------------------------
  function getModelMatrix(inst) {
    try {
      const m = inst.object3d && inst.object3d.model && (inst.object3d.model._model || inst.object3d.model);
      return m && m.modelMatrix ? m.modelMatrix : null;
    } catch (e) { return null; }
  }

  function getAircraftFrame() {
    const inst = geofs.aircraft.instance;
    const R = Number(inst.boundingSphereRadius) || 20;
    let mm = getModelMatrix(inst);
    // In cockpit and some other views GeoFS stops updating the exterior model's matrix while the aircraft
    // keeps moving. Detect that (aircraft moves, matrix doesn't) and use llaLocation + htr instead.
    const lla = inst.llaLocation;
    if (mm && lla) {
      Cesium.Matrix4.getTranslation(mm, scratchT);
      Cesium.Cartesian3.fromDegrees(Number(lla[1]), Number(lla[0]), Number(lla[2]), undefined, scratchLLA);
      if (stale.has) {
        const mmMoved = Cesium.Cartesian3.distance(scratchT, stale.mm) > 0.001;
        const llaMoved = Cesium.Cartesian3.distance(scratchLLA, stale.lla) > 0.05;
        if (mmMoved) stale.on = false;
        else if (llaMoved) stale.on = true;
      }
      Cesium.Cartesian3.clone(scratchT, stale.mm);
      Cesium.Cartesian3.clone(scratchLLA, stale.lla);
      stale.has = true;
      if (stale.on) mm = null;
    }
    if (mm) {
      Cesium.Matrix4.getTranslation(mm, frame.pos);
      colToVec(mm, 0, frame.right);
      colToVec(mm, 1, frame.fwd);
      colToVec(mm, 2, frame.up);
      alignForwardWithHeading(inst, frame);
      frame.hasMatrix = true;
      frame.radius = R;
      return frame;
    }
    const htr = inst.htr;
    if (!lla || !htr) return null;
    const h = Cesium.Math.toRadians(Number(htr[0]) + settings.headingOffset);
    const p = Cesium.Math.toRadians(Number(htr[1]) * settings.pitchSign);
    const rl = Cesium.Math.toRadians((Number(htr[2]) || 0) * settings.rollSign);
    if (!isFinite(h) || !isFinite(p)) return null;
    Cesium.Cartesian3.fromDegrees(Number(lla[1]), Number(lla[0]), Number(lla[2]), undefined, frame.pos);
    Cesium.Transforms.eastNorthUpToFixedFrame(frame.pos, undefined, scratchMat);
    setENU(scratchMat, Math.sin(h) * Math.cos(p), Math.cos(h) * Math.cos(p), Math.sin(p), frame.fwd);
    setENU(scratchMat, Math.cos(h), -Math.sin(h), 0, frame.right);
    Cesium.Cartesian3.normalize(Cesium.Cartesian3.cross(frame.right, frame.fwd, frame.up), frame.up);
    if (rl) {   // roll: rotate right/up around forward (positive = right wing down)
      const c = Math.cos(rl), sn = Math.sin(rl);
      const r0 = Cesium.Cartesian3.clone(frame.right, scratchR0), u0 = Cesium.Cartesian3.clone(frame.up, scratchU0);
      frame.right.x = r0.x * c - u0.x * sn; frame.right.y = r0.y * c - u0.y * sn; frame.right.z = r0.z * c - u0.z * sn;
      frame.up.x = u0.x * c + r0.x * sn; frame.up.y = u0.y * c + r0.y * sn; frame.up.z = u0.z * c + r0.z * sn;
    }
    frame.hasMatrix = false;
    frame.radius = R;
    return frame;
  }

  // Some models (e.g. the DC-10) are rotated inside their model matrix; GeoFS' heading is reliable,
  // so use the horizontal model axis that best matches it as "forward".
  const axisCand = [];
  function alignForwardWithHeading(inst, f) {
    const htr = inst.htr;
    if (!htr || !isFinite(Number(htr[0]))) return;
    Cesium.Transforms.eastNorthUpToFixedFrame(f.pos, undefined, scratchMat);
    const h = Cesium.Math.toRadians(Number(htr[0]));
    setENU(scratchMat, Math.sin(h), Math.cos(h), 0, scratchHdg);
    if (!axisCand.length) for (let i = 0; i < 4; i++) axisCand.push(new Cesium.Cartesian3());
    Cesium.Cartesian3.clone(f.fwd, axisCand[0]);
    Cesium.Cartesian3.negate(f.fwd, axisCand[1]);
    Cesium.Cartesian3.clone(f.right, axisCand[2]);
    Cesium.Cartesian3.negate(f.right, axisCand[3]);
    let best = 0, bestDot = -2;
    for (let i = 0; i < 4; i++) {
      const d = Cesium.Cartesian3.dot(axisCand[i], scratchHdg);
      if (d > bestDot) { bestDot = d; best = i; }
    }
    f.axisFix = best;
    if (best === 0) return;
    Cesium.Cartesian3.clone(axisCand[best], f.fwd);
    Cesium.Cartesian3.normalize(Cesium.Cartesian3.cross(f.fwd, f.up, f.right), f.right);
  }

  function colToVec(m, idx, out) {
    Cesium.Matrix4.getColumn(m, idx, scratchC4);
    out.x = scratchC4.x; out.y = scratchC4.y; out.z = scratchC4.z;
    return Cesium.Cartesian3.normalize(out, out);
  }

  function setENU(enuMat, e, n, u, out) {
    scratchENU.x = e; scratchENU.y = n; scratchENU.z = u;
    Cesium.Matrix4.multiplyByPointAsVector(enuMat, scratchENU, out);
    return Cesium.Cartesian3.normalize(out, out);
  }

  function localToWorld(f, x, y, z, out) {
    out.x = f.pos.x + f.right.x * x + f.fwd.x * y + f.up.x * z;
    out.y = f.pos.y + f.right.y * x + f.fwd.y * y + f.up.y * z;
    out.z = f.pos.z + f.right.z * x + f.fwd.z * y + f.up.z * z;
    return out;
  }

  function beamDir(f, tiltDeg, yawDeg, out) {
    const t = Cesium.Math.toRadians(tiltDeg), y = Cesium.Math.toRadians(yawDeg || 0);
    const cf = Math.cos(t) * Math.cos(y), cr = Math.cos(t) * Math.sin(y), cu = Math.sin(t);
    out.x = f.fwd.x * cf + f.right.x * cr + f.up.x * cu;
    out.y = f.fwd.y * cf + f.right.y * cr + f.up.y * cu;
    out.z = f.fwd.z * cf + f.right.z * cr + f.up.z * cu;
    return Cesium.Cartesian3.normalize(out, out);
  }

  // Gear state. GeoFS reports a gear position between 0 and 1; which end means "down" is learned
  // while the aircraft sits on the ground (the gear must be down then). Fixed-gear aircraft never
  // report a retracted gear, so their lamps stay on.
  const gearCal = { id: null, downVal: null, value: null };
  function readGearValue(inst) {
    const sources = [];
    try { sources.push(geofs.animation.values); } catch (e) {}
    try { sources.push(inst.animationValue); } catch (e) {}
    for (const src of sources) {
      if (!src) continue;
      for (const k of ['gearPosition', 'gearpos', 'gearPos']) {
        const v = src[k];
        if (typeof v === 'number' && isFinite(v)) return v;
      }
    }
    return null;
  }
  function gearRetracted() {
    if (!settings.gearLogic) return false;
    try {
      const inst = geofs.aircraft.instance;
      const gp = readGearValue(inst);
      gearCal.value = gp;
      if (gp === null) return false;
      if (gearCal.id !== inst.id) { gearCal.id = inst.id; gearCal.downVal = null; }
      if (inst.groundContact) gearCal.downVal = gp > 0.5 ? 1 : 0;
      const down = gearCal.downVal != null ? gearCal.downVal : 0;
      return Math.abs(gp - down) > 0.5;
    } catch (e) { return false; }
  }
  // Is this lamp mounted on the (nose) gear? Explicit flag, else: on the centreline, below the
  // fuselage and ahead of the reference point.
  function lampOnGear(lp) {
    if (lp.gear != null) return !!lp.gear;
    return Math.abs(Number(lp.x) || 0) < 1 && (Number(lp.z) || 0) < -0.3 && (Number(lp.y) || 0) > 0;
  }

  function lightsShouldBeOn() {
    try {
      const night = geofs.animation.values.night;
      if (night !== undefined) return !!night;
    } catch (e) {}
    return performance.now() - lastLightsOnAt < 2000;
  }

  // ------------------------------------------------------------------
  // Per-aircraft lamp layouts
  // Each aircraft has its own list of lamps. A lamp: { type: 'taxi'|'landing'|'turnoff', x, y, z,
  //   tilt?, yaw?, strength?, mirror?, coneInner?, coneOuter?, range?, falloff? }
  // x right, y forward, z up, metres from the model origin. mirror: true = a left/right pair (±x, ±yaw).
  // Positions and lamp counts tuned by hand in GeoFS 4.0 for every built-in aircraft below.
  // Priority: settings.perAircraft > saved (localStorage) > built-in > automatic.
  // ------------------------------------------------------------------
  const lamp = (type, x, y, z, o) => Object.assign({ type, x, y, z }, o || {});
  const AIRCRAFT_LAYOUTS = {
    '2': { name: 'Cessna 172', headlightIntensity: 2, lamps: [
      lamp('landing', 0, 2.1, -0.8, { tilt: -9, range: 200, coneOuter: 15, coneInner: 4 }),
      lamp('taxi', 0, 2.1, -0.8, { tilt: -9, coneOuter: 30, coneInner: 4, strength: 0.7 }),
    ] },
    '4': { name: 'Boeing 737-700', headlightIntensity: 2, lamps: [
      lamp('taxi', 0, 13.4, -1.85, { tilt: -5, strength: 0.6 }),
      lamp('landing', 2.2, 5, -0.5, { tilt: -1, yaw: 2, mirror: true }),
      lamp('turnoff', 2.5, 4.8, -0.4, { yaw: 20, mirror: true, strength: 0.7 }),
    ] },
    '5': { name: 'Embraer Phenom 100', headlightIntensity: 1.6, lamps: [
      lamp('landing', 0.77, 1.5, -0.35, { tilt: -1, yaw: 4, mirror: true, strength: 1.5 }),
      lamp('taxi', 0.77, 1.5, -0.35, { mirror: true, tilt: -1, yaw: 3, coneOuter: 19, coneInner: 10, strength: 0.7 }),
    ] },
    '6': { name: 'DHC-6 Twin Otter', headlightIntensity: 1.6, lamps: [
      lamp('taxi', -0.3, 3.4, -1.05, { tilt: -5, strength: 0.9 }),
      lamp('landing', 3.6, -0.1, 1.27, { tilt: -11, yaw: 2, mirror: true, strength: 0.8, coneOuter: 15, coneInner: 4 }),
    ] },
    '7': { headlightIntensity: 2, lamps: [
      lamp('taxi', 0.28, 3.5, -1.03, { strength: 0.8, coneOuter: 30, coneInner: 10 }),
      lamp('landing', 0.28, 3.5, -1.2, { coneOuter: 15, coneInner: 4, strength: 1.3 }),
    ] },
    '9': { headlightIntensity: 2, lamps: [] },   // no headlights
    '10': { name: 'Airbus A380', headlightIntensity: 2, lamps: [
      lamp('taxi', 0, 29.1, -2.9, { tilt: -6, strength: 0.8 }),
      lamp('landing', 5.06, 13.2, 0.2, { tilt: -1.5, yaw: 2, mirror: true, strength: 0.8 }),
      lamp('turnoff', 0.2, 28.8, -2.43, { yaw: 22, mirror: true, strength: 0.7 }),
    ] },
    '12': { name: 'Pilatus PC-7 Mk-I', headlightIntensity: 1.8, lamps: [
      lamp('landing', 1.2, -0.12, -0.3, { tilt: -1, yaw: 4, mirror: true, strength: 1.2 }),
    ] },
    '16': { headlightIntensity: 2, lamps: [
      lamp('landing', 5.55, 0.5, -0.58, { yaw: 2, mirror: true, tilt: -20, coneOuter: 20, coneInner: 4, strength: 0.8, range: 800 }),
    ] },
    '17': { name: 'McDonnell Douglas DC-10-40', headlightIntensity: 2, lamps: [
      lamp('taxi', 0.18, 22.7, -1.5, { tilt: -6, strength: 0.7, mirror: true, coneOuter: 35, coneInner: 10 }),
      lamp('landing', 2.48, 25, 0.4, { tilt: -1.5, yaw: 8, mirror: true, range: 300, strength: 0.8 }),
      lamp('turnoff', 3.6, 9, 0.5, { mirror: true, yaw: 30, strength: 1.5, range: 250 }),
      lamp('landing', 0.18, 22.7, -1.5, { mirror: true, strength: 1 }),
    ] },
    '18': { headlightIntensity: 2, lamps: [
      lamp('landing', 0.13, 5, -0.25, { yaw: 5, mirror: true, strength: 0.9, tilt: -4, coneOuter: 15, coneInner: 4 }),
      lamp('taxi', 0, 5.1, -0.82, { coneOuter: 35, coneInner: 10, tilt: -4, strength: 0.8, range: 400 }),
    ] },
    '20': { headlightIntensity: 2, lamps: [
      lamp('taxi', 0.3, 16.3, -0.6, { strength: 0.7, mirror: true }),
      lamp('landing', 1.2, 13.9, -0.25, { yaw: 2, mirror: true, strength: 1.4 }),
      lamp('turnoff', 0.85, 26.85, -0.1, { mirror: true, strength: 1, coneOuter: 30, coneInner: 12, yaw: 35 }),
    ] },
    '22': { headlightIntensity: 2, lamps: [
      lamp('landing', 0, 1.5, -0.1, { range: 250, coneOuter: 15, coneInner: 4, strength: 0.8, tilt: -4 }),
      lamp('taxi', 0, 1.5, -0.1, { mirror: true, coneOuter: 30, coneInner: 10, strength: 0.3 }),
    ] },
    '24': { name: 'Airbus A350', headlightIntensity: 2, lamps: [
      lamp('taxi', 0, 27.6, -2.6, { tilt: -6, strength: 0.9 }),
      lamp('landing', 4.2, 9, -0.2, { tilt: -1.5, yaw: 6, mirror: true, coneOuter: 13, coneInner: 4, range: 700, strength: 1.3 }),
      lamp('turnoff', 0.14, 27.5, -2.77, { yaw: 30, mirror: true, strength: 1.4, coneOuter: 30, coneInner: 1, range: 200 }),
      lamp('landing', 0.28, 27.3, -1.84, { mirror: true, strength: 0.8 }),
    ] },
    '25': { name: 'Boeing 777-300ER', headlightIntensity: 2, lamps: [
      lamp('landing', 3.8, 7.3, 0.3, { tilt: -1.5, yaw: 2, mirror: true }),
      lamp('turnoff', 3.9, 7.3, 0.3, { yaw: 20, mirror: true, strength: 0.8, range: 200 }),
      lamp('taxi', 0.26, 28.8, -2.2, { mirror: true, strength: 0.5 }),
      lamp('landing', 0.232, 28.8, -1.9, { mirror: true, strength: 1 }),
    ] },
    '27': { headlightIntensity: 2, lamps: [
      lamp('taxi', 0, 5.3, -1, { strength: 0.8, coneOuter: 35, coneInner: 10 }),
      lamp('landing', 0, 5.3, -1, { coneOuter: 15, coneInner: 4 }),
    ] },
    '28': { name: 'Beechcraft Baron B55', headlightIntensity: 1.8, lamps: [
      lamp('taxi', 0, 2, -0.63, { tilt: -4, strength: 1, coneOuter: 35, coneInner: 10 }),
      lamp('landing', 4.9, 0.5, 0.08, { tilt: -5, yaw: 1, mirror: true, range: 250, strength: 0.9 }),
    ] },
    '29': { headlightIntensity: 2, lamps: [
      lamp('landing', 0.14, 3.9, -0.98, { yaw: 3, mirror: true, strength: 1, coneOuter: 15, coneInner: 4 }),
      lamp('taxi', 0.14, 3.9, -0.98, { mirror: true, yaw: 10, strength: 0.7, coneOuter: 30, coneInner: 10 }),
    ] },
    '5947': { name: 'Avro RJ100 (BAe 146-300)', headlightIntensity: 2, lamps: [
      lamp('turnoff', 1.4, 2.2, 1.07, { mirror: true, gear: false, strength: 0.6, tilt: -3, yaw: 25, coneOuter: 25, range: 160 }),
      lamp('landing', 5.07, 0.47, 0.92, { mirror: true, gear: false, strength: 3, tilt: -1, yaw: 1, coneOuter: 13, range: 1000 }),
      lamp('taxi', 5.25, 0.4, 0.9, { mirror: true, gear: false, strength: 1, tilt: -4, yaw: 0, coneOuter: 30, range: 350 }),
    ] },
    '6012': { headlightIntensity: 2, lamps: [
      lamp('taxi', 0.25, 22.7, -1.6, { strength: 0.5, mirror: true }),
      lamp('landing', 3.3, 5.9, 0.2, { yaw: 4, mirror: true, coneOuter: 9, coneInner: 4 }),
      lamp('landing', 0.25, 22.7, -1.6, { mirror: true, strength: 0.6, coneOuter: 8, coneInner: 4, tilt: -1.5 }),
      lamp('turnoff', 0.2, 22.7, -2.35, { mirror: true, strength: 1, yaw: 25 }),
    ] },
  };

  let savedLayouts = loadJSON(AIRCRAFT_KEY) || {};

  // Old format { taxiLight, landingLight } -> lamps
  function normalizeLayout(l) {
    if (!l) return null;
    if (Array.isArray(l.lamps)) return l;
    const lamps = [];
    if (l.taxiLight) lamps.push(Object.assign({ type: 'taxi' }, l.taxiLight));
    if (l.landingLight) lamps.push(Object.assign({ type: 'landing', mirror: l.landingLight.mirror !== false }, l.landingLight));
    return { lamps, headlightIntensity: l.headlightIntensity };
  }

  function readCollisionPoints(inst) {
    const out = [];
    try {
      for (const p of inst.collisionPoints || []) {
        const v = Array.isArray(p) ? p : (p && (p.position || p.value));
        if (Array.isArray(v) && v.length >= 3 && v.every((n) => typeof n === 'number' && isFinite(n))) out.push(v);
      }
    } catch (e) {}
    return out;
  }

  let autoCache = { key: null, layout: null };
  function autoLayout(inst, R) {
    const key = String(inst.id) + '|' + R;
    if (autoCache.key === key && autoCache.inst === inst) return autoCache.layout;
    const pts = readCollisionPoints(inst);
    let nose = null, minZ = 0;
    for (const p of pts) {
      if (Math.abs(p[0]) < 1.0 && p[2] < -0.5 && (!nose || p[1] > nose[1])) nose = p;
      if (Math.abs(p[0]) < 8 && p[2] < minZ) minZ = p[2];
    }
    if (nose && nose[1] < R * 0.2) nose = null;
    const ty = nose ? nose[1] + 0.4 : Math.min(40, Math.max(1.5, R * 0.47));
    const tz = nose ? nose[2] - 0.6 : (minZ < 0 ? Math.max(minZ * 0.9, -3) : -Math.min(3, Math.max(0.4, R * 0.05)));
    const layout = {
      headlightIntensity: 2,
      lamps: [
        lamp('taxi', 0, ty, tz, { strength: 0.6 }),
        lamp('landing', Math.min(6, Math.max(0.8, R * 0.085)), ty * 0.22, tz + 0.6, { yaw: 2, mirror: true }),
      ],
      source: nose ? 'auto (collision points)' : 'auto (size)',
    };
    autoCache = { key, inst, layout };
    return layout;
  }

  function layoutFor(inst, R) {
    const id = String(inst.id);
    const live = normalizeLayout(settings.perAircraft[id]);
    const saved = normalizeLayout(savedLayouts[id]);
    const builtIn = AIRCRAFT_LAYOUTS[id];
    const pick = live || saved || builtIn || autoLayout(inst, R);
    return {
      lamps: pick.lamps || [],
      headlightIntensity: typeof pick.headlightIntensity === 'number' ? pick.headlightIntensity : 2,
      name: (builtIn && builtIn.name) || null,
      source: live ? 'live edit' : saved ? 'saved' : builtIn ? 'built-in' : pick.source || 'auto',
    };
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    if (!m) return [1, 1, 1];
    const n = parseInt(m[1], 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }

  // ------------------------------------------------------------------
  // Uniform data (preallocated, filled in place — never resized)
  // ------------------------------------------------------------------
  const posArr = [], colArr = [], spotPosArr = [], spotDirArr = [], spotConeArr = [], spotColArr = [];
  let scratchWC, scratchEC, scratchENU, scratchDirWC, scratchMat, scratchC4, scratchNose, scratchHdg;
  let frame = null;
  let scratchT, scratchLLA, scratchR0, scratchU0;
  const stale = { has: false, on: false, mm: null, lla: null };
  let count = 0, spotCount = 0;
  let lastLightsOnAt = -1e9;
  let lastFrame = -1;
  let consecutiveErrors = 0;

  function initArrays() {
    if (posArr.length) return;
    for (let i = 0; i < MAX_LIGHTS; i++) {
      posArr.push(new Cesium.Cartesian4(0, 0, 0, 0));
      colArr.push(new Cesium.Cartesian3(0, 0, 0));
    }
    for (let i = 0; i < MAX_SPOTS; i++) {
      spotPosArr.push(new Cesium.Cartesian4(0, 0, 0, 0));
      spotDirArr.push(new Cesium.Cartesian3(0, 0, 1));
      spotConeArr.push(new Cesium.Cartesian4(1, 0.9, 600, 0.0001));
      spotColArr.push(new Cesium.Cartesian3(0, 0, 0));
    }
    scratchWC = new Cesium.Cartesian3();
    scratchEC = new Cesium.Cartesian3();
    scratchENU = new Cesium.Cartesian3();
    scratchDirWC = new Cesium.Cartesian3();
    scratchNose = new Cesium.Cartesian3();
    scratchHdg = new Cesium.Cartesian3();
    scratchMat = new Cesium.Matrix4();
    scratchC4 = new Cesium.Cartesian4();
    scratchT = new Cesium.Cartesian3(); scratchLLA = new Cesium.Cartesian3();
    scratchR0 = new Cesium.Cartesian3(); scratchU0 = new Cesium.Cartesian3();
    stale.mm = new Cesium.Cartesian3(); stale.lla = new Cesium.Cartesian3();
    frame = { pos: new Cesium.Cartesian3(), fwd: new Cesium.Cartesian3(), up: new Cesium.Cartesian3(),
              right: new Cesium.Cartesian3(), hasMatrix: false, radius: 20 };
  }

  function primWorldPos(p) {
    let visible = false;
    try { visible = !!p.show; } catch (e) {}
    if (!visible) return null;
    try { if (p.color && typeof p.color.alpha === 'number' && p.color.alpha <= 0.01) return null; } catch (e) {}
    const wc = isWorldVec(p._actualPosition) ? p._actualPosition : p.position;
    return isWorldVec(wc) ? wc : null;
  }

  let markers = null;
  function pushSpot(view, wc, dirWC, lampDef, typeName, scale) {
    if (spotCount >= spotLimit()) return;
    const T = settings.types[typeName] || settings.types.landing;
    if (markers) {
      try {
        const a = markers.get(spotCount * 2), b = markers.get(spotCount * 2 + 1);
        a.position = wc; a.show = true;
        b.position = Cesium.Cartesian3.add(wc, Cesium.Cartesian3.multiplyByScalar(dirWC, 40, new Cesium.Cartesian3()), new Cesium.Cartesian3());
        b.show = true;
      } catch (e) {}
    }
    Cesium.Matrix4.multiplyByPoint(view, wc, scratchEC);
    const sp = spotPosArr[spotCount];
    sp.x = scratchEC.x; sp.y = scratchEC.y; sp.z = scratchEC.z;
    sp.w = (lampDef.strength != null ? lampDef.strength : 1) * T.intensity * scale;
    Cesium.Matrix4.multiplyByPointAsVector(view, dirWC, scratchEC);
    Cesium.Cartesian3.normalize(scratchEC, spotDirArr[spotCount]);
    const ci = lampDef.coneInner != null ? lampDef.coneInner : T.coneInner;
    const co = lampDef.coneOuter != null ? lampDef.coneOuter : T.coneOuter;
    const k = spotConeArr[spotCount];
    k.x = Math.cos(Cesium.Math.toRadians(Math.min(ci, co - 0.5)));
    k.y = Math.cos(Cesium.Math.toRadians(co));
    k.z = lampDef.range != null ? lampDef.range : T.range;
    k.w = lampDef.falloff != null ? lampDef.falloff : T.falloff;
    const rgb = hexToRgb(lampDef.color || T.color);
    const c = spotColArr[spotCount];
    c.x = rgb[0]; c.y = rgb[1]; c.z = rgb[2];
    spotCount++;
  }

  function refresh() {
    const scene = getScene();
    if (!scene || !posArr.length) return;
    const fn = scene.frameState ? scene.frameState.frameNumber : performance.now();
    if (fn === lastFrame) return;
    lastFrame = fn;

    try {
      rescanLights(performance.now());
      const view = scene.camera.viewMatrix;
      const maxD2 = settings.maxDistance * settings.maxDistance;

      let n = 0;
      for (const L of lightList) {
        if (!L.animOn || settings.switches[L.group] === false) continue;
        const wc = isWorldVec(L.prim._actualPosition) ? L.prim._actualPosition : L.prim.position;
        if (!isWorldVec(wc)) continue;
        Cesium.Cartesian3.clone(wc, scratchWC);
        Cesium.Matrix4.multiplyByPoint(view, scratchWC, scratchEC);
        const d2 = scratchEC.x * scratchEC.x + scratchEC.y * scratchEC.y + scratchEC.z * scratchEC.z;
        if (d2 > maxD2) continue;
        const pa = posArr[n];
        pa.x = scratchEC.x; pa.y = scratchEC.y; pa.z = scratchEC.z;
        pa.w = boostFor(L.group) * settings.pointIntensity;
        const ca = colArr[n];
        ca.x = L.color[0]; ca.y = L.color[1]; ca.z = L.color[2];
        if (++n >= MAX_LIGHTS) break;
      }
      for (let i = n; i < MAX_LIGHTS; i++) posArr[i].w = 0;
      count = n;

      spotCount = 0;
      const mode = settings.headlightMode;
      if (count > 0) lastLightsOnAt = performance.now();
      const wantReal = settings.headlights && spotList.length > 0;
      const wantVirtual = !wantReal && mode !== 'off';
      const gearUp = (wantReal || wantVirtual) && gearRetracted();
      if (wantReal || wantVirtual) {
        const f = getAircraftFrame();
        if (f) {
          if (wantReal) {
            for (const S of spotList) {
              if (settings.switches[S.type] === false) continue;
              if (gearUp && S.type !== 'landing') continue;
              const wc = primWorldPos(S.prim);
              if (!wc) continue;
              const T = settings.types[S.type];
              pushSpot(view, wc, beamDir(f, T.tilt, 0, scratchDirWC), {}, S.type, settings.headlightIntensity * 2);
            }
          }
          if (wantVirtual) {
            const lay = layoutFor(geofs.aircraft.instance, f.radius);
            const scale = lay.headlightIntensity * settings.headlightIntensity;
            for (const lp of lay.lamps) {
              if (!lp || (lp.strength != null && lp.strength <= 0)) continue;
              if (settings.switches[lp.type || 'landing'] === false) continue;
              if (gearUp && lampOnGear(lp)) continue;
              const T = settings.types[lp.type] || settings.types.landing;
              const tilt = lp.tilt != null ? lp.tilt : T.tilt;
              const yaw = lp.yaw || 0;
              const x = Number(lp.x) || 0, y = Number(lp.y) || 0, z = Number(lp.z) || 0;
              if (lp.mirror) {
                pushSpot(view, localToWorld(f, -Math.abs(x), y, z, scratchNose), beamDir(f, tilt, -yaw, scratchDirWC), lp, lp.type, scale);
                pushSpot(view, localToWorld(f, Math.abs(x), y, z, scratchNose), beamDir(f, tilt, yaw, scratchDirWC), lp, lp.type, scale);
              } else {
                pushSpot(view, localToWorld(f, x, y, z, scratchNose), beamDir(f, tilt, yaw, scratchDirWC), lp, lp.type, scale);
              }
            }
          }
        }
      }
      for (let i = spotCount; i < MAX_SPOTS; i++) {
        spotPosArr[i].w = 0;
        if (markers) { try { markers.get(i * 2).show = false; markers.get(i * 2 + 1).show = false; } catch (e) {} }
      }
      consecutiveErrors = 0;
    } catch (e) {
      count = 0; spotCount = 0;
      if (++consecutiveErrors === 30) {
        console.error(LOG, 'too many errors, disabling effect.', e);
        api.disable();
      }
    }
  }

  // ------------------------------------------------------------------
  // Stage management (+ watchdog against the black-scene-on-load problem)
  // ------------------------------------------------------------------
  let stage = null;
  let addedAt = 0;
  let renderErrorRemover = null;
  let watchdog = null;
  let preRenderRemover = null;
  let readds = 0;

  function getScene() {
    try { return geofs.api.viewer.scene; } catch (e) { return null; }
  }

  function u(fn) { return function () { refresh(); return fn(); }; }

  function inCockpitView() {
    try { return /^cockpit/i.test(String(geofs.camera.currentModeName || '')); } catch (e) { return false; }
  }

  function addStage() {
    const scene = getScene();
    if (!scene || stage) return;
    stage = new Cesium.PostProcessStage({
      name: 'geofsLightsLite',
      fragmentShader: buildShader(cesiumIsModern()),
      uniforms: {
        u_lightPosEC: u(() => posArr),
        u_lightColor: u(() => colArr),
        u_count: u(() => (settings.enabled ? count : 0)),
        u_spotPosEC: u(() => spotPosArr),
        u_spotDirEC: u(() => spotDirArr),
        u_spotCone: u(() => spotConeArr),
        u_spotColor: u(() => spotColArr),
        u_spotCount: u(() => (settings.enabled ? spotCount : 0)),
        u_logDepth: () => {
          const sc = getScene();
          const fs = sc && sc.frameState;
          return (fs && typeof fs.useLogDepth === 'boolean' ? fs.useLogDepth : !!(sc && sc.logarithmicDepthBuffer)) ? 1 : 0;
        },
        u_intensity: () => settings.intensity,
        u_range: () => settings.range,
        u_falloff: () => settings.falloff,
        u_halo: () => settings.halo,
        u_core: () => settings.core,
        u_lampSize: () => Math.max(0.05, settings.lampSize),
        u_pixelAngle: () => {
          const sc = getScene();
          const fr = sc && sc.camera && sc.camera.frustum;
          const fovy = (fr && (fr.fovy || fr._fovy)) || 0.8;
          const h = (sc && (sc.drawingBufferHeight || (sc.canvas && sc.canvas.height))) || 1000;
          return fovy / h;
        },
        u_spotGlare: () => settings.headlightGlare,
        u_nearFade: () => settings.nearFade,
        u_dayFactor: () => settings.dayFactor,
        u_daySpill: () => (settings.daySurfaces ? 1 : 0),
        u_texGain: () => 1.6 * Math.max(0, Math.min(1, settings.contrast)),
        u_fill: () => 0.8 - 0.25 * Math.max(0, Math.min(1, settings.contrast)),
        // No visible cones from the cockpit: there you only see the lit surfaces, as in reality.
        // (window.__kxCloudGlowOn: another script draws the cones with real cloud data.)
        u_haze: () => (settings.beams && !inCockpitView() && !window.__kxCloudGlowOn ? Math.max(0, settings.haze) * 0.06 : 0),
        u_cloud: () => (settings.beams && !inCockpitView() && !window.__kxCloudGlowOn ? Math.max(0, settings.cloudScatter) * 0.08 : 0),
      },
    });
    scene.postProcessStages.add(stage);
    addedAt = performance.now();
  }

  function removeStage() {
    const scene = getScene();
    if (stage && scene) {
      try { scene.postProcessStages.remove(stage); } catch (e) {}
    }
    stage = null;
  }

  function readdStage(reason) {
    if (!settings.enabled || readds >= 6) return;
    readds++;
    removeStage();
    addStage();
    console.log(LOG, 're-attached effect (' + reason + ')');
  }

  // GeoFS adds its own post-process stages while loading. If ours ends up before them the scene can go
  // black (the same thing turning the effect off/on fixed). Keep ours last, and re-attach once after loading settles.
  function startWatchdog() {
    clearInterval(watchdog);
    let ticks = 0;
    watchdog = setInterval(() => {
      ticks++;
      const sc = getScene();
      if (!sc || !stage || !settings.enabled) return;
      try {
        const pps = sc.postProcessStages;
        if (pps.length && pps.get(pps.length - 1) !== stage) readdStage('not last in chain');
        else if (ticks === 3) readdStage('after load');
      } catch (e) {}
    }, 2000);
  }

  function onRenderError(scene, err) {
    const msg = String((err && (err.message || err)) || '');
    const ours = /u_lightPosEC|u_spot|geofsLightsLite|shader/i.test(msg) || performance.now() - addedAt < 8000;
    if (!stage || !ours) return;
    console.error(LOG, 'render error, removing effect:', msg.slice(0, 300));
    removeStage();
    settings.enabled = false;
    try {
      const viewer = geofs.api.viewer;
      if (viewer && viewer.useDefaultRenderLoop === false) viewer.useDefaultRenderLoop = true;
      document.querySelectorAll('.cesium-widget-errorPanel').forEach((el) => el.remove());
    } catch (e) {}
  }

  // ------------------------------------------------------------------
  // Settings panel (Alt+H)
  // ------------------------------------------------------------------
  let panel = null, panelTimer = null, lastPanelAircraft = null, rebuildTimer = null;
  const refreshers = [];

  const CSS = `
    #lls-panel{position:fixed;top:70px;right:16px;width:330px;max-height:calc(100vh - 100px);overflow:auto;z-index:100000;
      background:rgba(16,18,24,.95);color:#e6e8ee;font:12px/1.35 system-ui,-apple-system,Segoe UI,sans-serif;border:1px solid #2c313c;
      border-radius:10px;box-shadow:0 10px 30px rgba(0,0,0,.5);user-select:none}
    #lls-panel .lls-head{position:sticky;top:0;display:flex;align-items:center;gap:8px;padding:9px 12px;background:#1b1f28;cursor:move;
      border-bottom:1px solid #2c313c;border-radius:10px 10px 0 0}
    #lls-panel .lls-head b{flex:1;font-size:13px}
    #lls-panel .lls-x{cursor:pointer;opacity:.7;font-size:16px;padding:0 4px}
    #lls-panel .lls-x:hover{opacity:1}
    #lls-panel details{border-bottom:1px solid #252a34}
    #lls-panel summary{padding:8px 12px;cursor:pointer;font-weight:600;color:#cfd5e2}
    #lls-panel .lls-body{padding:2px 12px 10px}
    #lls-panel .lls-row{display:flex;align-items:center;gap:8px;margin:5px 0}
    #lls-panel .lls-row label{flex:0 0 112px;color:#aeb5c4}
    #lls-panel .lls-row input[type=range]{flex:1;accent-color:#7aa2ff}
    #lls-panel .lls-row .lls-val{flex:0 0 42px;text-align:right;font-variant-numeric:tabular-nums;color:#e6e8ee}
    #lls-panel input[type=color]{width:42px;height:22px;border:0;background:none;padding:0}
    #lls-panel select,#lls-panel input[type=number]{background:#11141b;color:#e6e8ee;border:1px solid #333a47;border-radius:5px;padding:2px 4px}
    #lls-panel input[type=number]{width:50px}
    #lls-panel button{background:#2a3242;color:#e6e8ee;border:1px solid #3a4459;border-radius:6px;padding:4px 9px;cursor:pointer;font-size:12px}
    #lls-panel button:hover{background:#34405a}
    #lls-panel .lls-lamp{background:#151922;border:1px solid #262c38;border-radius:7px;padding:6px 8px;margin:6px 0}
    #lls-panel .lls-lamp .lls-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:4px 6px;margin-top:5px}
    #lls-panel .lls-lamp .lls-grid span{display:block;color:#8d95a6;font-size:10px}
    #lls-panel .lls-note{color:#8d95a6;font-size:11px;margin:4px 0}
    #lls-panel .lls-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
  `;

  function el(tag, attrs, parent) {
    const e = document.createElement(tag);
    if (attrs) for (const k of Object.keys(attrs)) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k === 'html') e.innerHTML = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    if (parent) parent.appendChild(e);
    return e;
  }

  // Generic slider bound to get/set
  function slider(parent, label, get, set, min, max, step, fmt) {
    const row = el('div', { class: 'lls-row' }, parent);
    el('label', { text: label }, row);
    const input = el('input', { type: 'range', min, max, step }, row);
    const val = el('span', { class: 'lls-val' }, row);
    const show = () => { const v = get(); input.value = v; val.textContent = fmt ? fmt(v) : (+v).toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0); };
    input.addEventListener('input', () => { set(parseFloat(input.value)); show(); persistSettings(); });
    refreshers.push(show); show();
  }
  function colorPick(parent, label, get, set) {
    const row = el('div', { class: 'lls-row' }, parent);
    el('label', { text: label }, row);
    const input = el('input', { type: 'color' }, row);
    const show = () => { input.value = get(); };
    input.addEventListener('input', () => { set(input.value); persistSettings(); });
    refreshers.push(show); show();
  }
  function choose(parent, label, get, set, options) {
    const row = el('div', { class: 'lls-row' }, parent);
    el('label', { text: label }, row);
    const s = el('select', null, row);
    for (const [v, t] of options) el('option', { value: v, text: t }, s);
    const show = () => { s.value = get(); };
    s.addEventListener('change', () => { set(s.value); persistSettings(); });
    refreshers.push(show); show();
  }
  function check(parent, label, get, set) {
    const row = el('div', { class: 'lls-row' }, parent);
    el('label', { text: label }, row);
    const c = el('input', { type: 'checkbox' }, row);
    const show = () => { c.checked = !!get(); };
    c.addEventListener('change', () => { set(c.checked); persistSettings(); });
    refreshers.push(show); show();
  }
  function section(title, open) {
    const d = el('details', null, panel);
    if (open) d.open = true;
    el('summary', { text: title }, d);
    return el('div', { class: 'lls-body' }, d);
  }

  const TYPE_NAMES = { taxi: 'Taxi', landing: 'Landing', takeoff: 'Takeoff', turnoff: 'Turnoff' };

  // Live per-aircraft edit: copy the current layout once, then edit the copy
  function editableLayout() {
    const inst = geofs.aircraft.instance;
    const id = String(inst.id);
    if (!settings.perAircraft[id]) {
      const cur = layoutFor(inst, Number(inst.boundingSphereRadius) || 20);
      settings.perAircraft[id] = { lamps: clone(cur.lamps), headlightIntensity: cur.headlightIntensity };
    } else {
      settings.perAircraft[id] = normalizeLayout(settings.perAircraft[id]);
    }
    return settings.perAircraft[id];
  }

  let aircraftBox = null;
  function renderAircraftSection() {
    if (!aircraftBox) return;
    aircraftBox.innerHTML = '';
    let inst;
    try { inst = geofs.aircraft.instance; } catch (e) { return; }
    if (!inst) return;
    const id = String(inst.id);
    const lay = layoutFor(inst, Number(inst.boundingSphereRadius) || 20);
    let name = lay.name;
    try { if (!name && geofs.aircraftList && geofs.aircraftList[id]) name = geofs.aircraftList[id].name; } catch (e) {}
    el('div', { class: 'lls-note', text: `Aircraft ${id}${name ? ' · ' + name : ''} · source: ${lay.source}` }, aircraftBox);

    const hiRow = el('div', { class: 'lls-row' }, aircraftBox);
    el('label', { text: 'Aircraft brightness' }, hiRow);
    const hi = el('input', { type: 'number', step: '0.1', min: '0', value: lay.headlightIntensity }, hiRow);
    hi.addEventListener('change', () => { editableLayout().headlightIntensity = parseFloat(hi.value) || 0; renderAircraftSection(); });

    lay.lamps.forEach((lp, idx) => {
      const box = el('div', { class: 'lls-lamp' }, aircraftBox);
      const top = el('div', { class: 'lls-row' }, box);
      const typeSel = el('select', null, top);
      for (const t of Object.keys(TYPE_NAMES)) el('option', { value: t, text: TYPE_NAMES[t] }, typeSel);
      typeSel.value = lp.type || 'landing';
      typeSel.addEventListener('change', () => { editableLayout().lamps[idx].type = typeSel.value; renderAircraftSection(); });
      const mirLab = el('label', { text: 'L + R' }, top);
      mirLab.style.flex = '0 0 auto';
      mirLab.title = 'Left and right pair (mirrored)';
      const mir = el('input', { type: 'checkbox' }, top);
      mir.checked = !!lp.mirror;
      mir.addEventListener('change', () => { editableLayout().lamps[idx].mirror = mir.checked; renderAircraftSection(); });
      const gearLab = el('label', { text: 'on gear' }, top);
      gearLab.style.flex = '1';
      gearLab.style.textAlign = 'right';
      gearLab.title = 'Mounted on the landing gear: goes out when the gear is retracted';
      const gearChk = el('input', { type: 'checkbox' }, top);
      gearChk.checked = lampOnGear(lp);
      gearChk.title = gearLab.title;
      gearChk.addEventListener('change', () => { editableLayout().lamps[idx].gear = gearChk.checked; renderAircraftSection(); });
      const del = el('button', { text: '✕' }, top);
      del.title = 'Remove lamp';
      del.addEventListener('click', () => { editableLayout().lamps.splice(idx, 1); renderAircraftSection(); });

      const grid = el('div', { class: 'lls-grid' }, box);
      const T = settings.types[lp.type] || settings.types.landing;
      const fields = [['x', 'x (right)', 0.1], ['y', 'y (fwd)', 0.1], ['z', 'z (up)', 0.1], ['strength', 'strength', 0.1],
        ['tilt', 'tilt ↓↑', 0.5], ['yaw', 'yaw ←→', 1], ['coneOuter', 'cone °', 1], ['range', 'range m', 10]];
      for (const [key, label, step] of fields) {
        const cell = el('div', null, grid);
        el('span', { text: label }, cell);
        const fallback = key === 'tilt' ? T.tilt : key === 'coneOuter' ? T.coneOuter : key === 'range' ? T.range : key === 'strength' ? 1 : 0;
        const inp = el('input', { type: 'number', step, value: lp[key] != null ? lp[key] : fallback }, cell);
        inp.addEventListener('change', () => {
          const L = editableLayout().lamps[idx];
          L[key] = parseFloat(inp.value);
          if (key === 'coneOuter') L.coneInner = Math.max(1, Math.min(L.coneInner != null ? L.coneInner : T.coneInner, L.coneOuter - 1));
          renderAircraftSection();
        });
      }
    });

    const btns = el('div', { class: 'lls-btns' }, aircraftBox);
    const add = el('button', { text: '+ Lamp' }, btns);
    add.addEventListener('click', () => {
      const L = editableLayout();
      const R = Number(inst.boundingSphereRadius) || 20;
      L.lamps.push(lamp('landing', Math.max(0.8, R * 0.085), R * 0.1, -1, { mirror: true }));
      renderAircraftSection();
    });
    const save = el('button', { text: 'Save' }, btns);
    save.addEventListener('click', () => { api.saveAircraft(); renderAircraftSection(); });
    const reset = el('button', { text: 'Default' }, btns);
    reset.title = 'Discard your own changes for this aircraft';
    reset.addEventListener('click', () => { api.clearAircraft(); renderAircraftSection(); });
    const mk = el('button', { text: markers ? 'Hide markers' : 'Show markers' }, btns);
    mk.title = 'Magenta = lamp, cyan = 40 m along the beam';
    mk.addEventListener('click', () => { api.showMarkers(!markers); renderAircraftSection(); });
    if (lay.lamps.length) {
      let total = 0;
      for (const lp of lay.lamps) total += lp.mirror ? 2 : 1;
      if (total > spotLimit()) el('div', { class: 'lls-note', text: `Note: ${total} lamps, only ${spotLimit()} are drawn (see Headlights → Max. headlights).` }, aircraftBox);
    }
    if (settings.perAircraft[id]) el('div', { class: 'lls-note', text: 'Changed, not saved yet.' }, aircraftBox);
  }

  function buildPanel() {
    if (!document.getElementById('lls-style')) {
      const st = el('style', { id: 'lls-style' }, document.head);
      st.textContent = CSS;
    }
    panel = el('div', { id: 'lls-panel' }, document.body);
    // Keep keys / wheel / mouse inside the panel away from GeoFS
    for (const ev of ['keydown', 'keyup', 'keypress', 'wheel', 'mousedown', 'pointerdown', 'dblclick']) {
      panel.addEventListener(ev, (e) => { if (!(ev.startsWith('key') && isOurCombo(e))) e.stopPropagation(); });
    }
    const head = el('div', { class: 'lls-head' }, panel);
    el('b', { text: 'Lights Lite ' + VERSION }, head);
    const x = el('span', { class: 'lls-x', text: '×' }, head);
    x.addEventListener('click', () => api.toggleUI(false));
    let drag = null;
    head.addEventListener('mousedown', (e) => {
      if (e.target === x) return;
      const r = panel.getBoundingClientRect();
      drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    });
    window.addEventListener('mousemove', (e) => {
      if (!drag || !panel) return;
      panel.style.left = Math.max(0, e.clientX - drag.dx) + 'px';
      panel.style.top = Math.max(0, e.clientY - drag.dy) + 'px';
      panel.style.right = 'auto';
    });
    window.addEventListener('mouseup', () => { drag = null; });

    const sw = section('Switches & binds', true);
    const bindBox = el('div', null, sw);
    renderBinds = () => {
      if (!panel) return;
      bindBox.innerHTML = '';
      for (const name of Object.keys(ACTIONS)) {
        const row = el('div', { class: 'lls-row' }, bindBox);
        const lab = el('label', { text: ACTIONS[name] }, row);
        lab.style.flex = '0 0 104px';
        if (name !== 'headlights' && name !== 'coldDark') {
          const c = el('input', { type: 'checkbox' }, row);
          c.checked = settings.switches[name] !== false;
          c.title = 'On / off';
          c.addEventListener('change', () => { settings.switches[name] = c.checked; toast(ACTIONS[name] + (c.checked ? ' on' : ' off')); persistSettings(); });
        } else {
          el('span', { text: '' }, row).style.width = '13px';
        }
        const b = el('button', { text: listening === name ? 'Press a key or button…' : bindLabel(settings.binds[name]) }, row);
        b.style.flex = '1';
        b.title = 'Click, then press a key or joystick button (Esc = cancel)';
        b.addEventListener('click', () => { listening = listening === name ? null : name; renderBinds(); });
        if (settings.binds[name]) {
          const x = el('button', { text: '✕' }, row);
          x.title = 'Remove bind';
          x.addEventListener('click', () => { delete settings.binds[name]; persistSettings(); renderBinds(); });
        }
      }
      el('div', { class: 'lls-note', text: 'Turning nav / beacon / strobe off also hides GeoFS\' own light sprites. Gear logic: lamps on the gear go out when it is retracted. Joystick buttons work once you have pressed any button in GeoFS.' }, bindBox);
    };
    refreshers.push(renderBinds);
    renderBinds();
    const cdRow = el('div', { class: 'lls-btns' }, sw);
    const cdBtn = el('button', { text: 'Cold & dark (all off)' }, cdRow);
    cdBtn.addEventListener('click', () => toggleSwitch('coldDark'));
    check(sw, 'Gear logic', () => settings.gearLogic, (v) => (settings.gearLogic = v));
    check(sw, 'On-screen messages', () => settings.toasts, (v) => (settings.toasts = v));

    const g = section('General', false);
    check(g, 'Effect on', () => settings.enabled && !!stage, (v) => (v ? api.enable() : api.disable()));
    slider(g, 'Overall brightness', () => settings.intensity, (v) => (settings.intensity = v), 0, 3, 0.05);
    slider(g, 'Lamps in daylight', () => settings.dayFactor, (v) => (settings.dayFactor = v), 0, 1, 0.05);
    check(g, 'Light surfaces by day', () => settings.daySurfaces, (v) => (settings.daySurfaces = v));
    slider(g, 'Surface contrast', () => settings.contrast, (v) => (settings.contrast = v), 0, 1, 0.05);
    check(g, 'Beams in haze / clouds', () => settings.beams, (v) => (settings.beams = v));
    slider(g, 'Haze', () => settings.haze, (v) => (settings.haze = v), 0, 1, 0.05);
    slider(g, 'Clouds', () => settings.cloudScatter, (v) => (settings.cloudScatter = v), 0, 2, 0.05);

    const h = section('Headlights', true);
    choose(h, 'Headlights', () => settings.headlightMode, (v) => (settings.headlightMode = v),
      [['auto', 'On'], ['off', 'Off']]);
    slider(h, 'Brightness', () => settings.headlightIntensity, (v) => (settings.headlightIntensity = v), 0, 4, 0.05);
    slider(h, 'Glare', () => settings.headlightGlare, (v) => (settings.headlightGlare = v), 0, 2, 0.05);
    slider(h, 'Max. headlights', () => spotLimit(), (v) => {
      if (spotLimit() === Math.round(v)) return;
      settings.maxSpots = Math.round(v);
      clearTimeout(rebuildTimer);
      rebuildTimer = setTimeout(() => { if (stage) { removeStage(); addStage(); } renderAircraftSection(); }, 400);
    }, 1, MAX_SPOTS, 1);
    for (const t of Object.keys(TYPE_NAMES)) {
      const T = settings.types[t];
      el('div', { class: 'lls-note', text: TYPE_NAMES[t] + ' lights' }, h).style.marginTop = '10px';
      colorPick(h, 'Colour', () => T.color, (v) => (T.color = v));
      slider(h, 'Strength', () => T.intensity, (v) => (T.intensity = v), 0, 3, 0.05);
      slider(h, 'Cone (degrees)', () => T.coneOuter, (v) => { T.coneOuter = v; T.coneInner = Math.min(T.coneInner, v - 1); }, 4, 60, 1);
      slider(h, 'Edge sharpness', () => T.coneInner / T.coneOuter, (v) => (T.coneInner = Math.max(1, T.coneOuter * v)), 0.1, 0.95, 0.05);
      slider(h, 'Range (m)', () => T.range, (v) => (T.range = v), 50, 1500, 10);
      slider(h, 'Default tilt', () => T.tilt, (v) => (T.tilt = v), -20, 5, 0.5);
    }

    const a = section('Lamps of this aircraft', false);
    aircraftBox = el('div', null, a);
    renderAircraftSection();

    const p = section('Aircraft lights (nav / beacon / strobe)', false);
    slider(p, 'Brightness', () => settings.pointIntensity, (v) => (settings.pointIntensity = v), 0, 3, 0.05);
    slider(p, 'Lamp core', () => settings.core, (v) => (settings.core = v), 0, 6, 0.1);
    slider(p, 'Bloom', () => settings.halo, (v) => (settings.halo = v), 0, 2, 0.05);
    slider(p, 'Lamp size (m)', () => settings.lampSize, (v) => (settings.lampSize = v), 0.1, 1.5, 0.05);
    slider(p, 'Light on airframe (m)', () => settings.range, (v) => (settings.range = v), 0, 60, 1);
    slider(p, 'Strobes', () => settings.strobeBoost, (v) => (settings.strobeBoost = v), 0, 5, 0.1);
    slider(p, 'Beacon', () => settings.beaconBoost, (v) => (settings.beaconBoost = v), 0, 5, 0.1);
    slider(p, 'Nav lights', () => settings.navBoost, (v) => (settings.navBoost = v), 0, 3, 0.05);
    slider(p, 'Cockpit shielding (m)', () => settings.nearFade, (v) => (settings.nearFade = v), 0, 15, 0.5);

    const r = el('div', { class: 'lls-body' }, panel);
    const btns = el('div', { class: 'lls-btns' }, r);
    const rs = el('button', { text: 'Reset all settings' }, btns);
    rs.addEventListener('click', () => {
      const keepPer = settings.perAircraft;
      const fresh = clone(DEFAULTS);
      for (const k of Object.keys(fresh)) settings[k] = fresh[k];
      settings.perAircraft = keepPer;
      try { localStorage.removeItem(SETTINGS_KEY); } catch (e) {}
      if (!stage) addStage();
      refreshers.forEach((f) => f());
    });
    el('div', { class: 'lls-note', text: 'Alt+H opens/closes this panel. Settings are saved automatically; lamp positions per aircraft with "Save".' }, r);

    panelTimer = setInterval(() => {
      let id = null;
      try { id = String(geofs.aircraft.instance.id); } catch (e) {}
      if (id !== lastPanelAircraft) { lastPanelAircraft = id; renderAircraftSection(); }
    }, 1000);
  }

  // ------------------------------------------------------------------
  // API
  // ------------------------------------------------------------------
  const api = {
    settings,
    version: VERSION,
    enable() { settings.enabled = true; readds = 0; if (!stage) addStage(); console.log(LOG, 'on'); refreshers.forEach((f) => f()); },
    disable() { settings.enabled = false; removeStage(); console.log(LOG, 'off'); refreshers.forEach((f) => f()); },
    toggle() { (settings.enabled && stage) ? api.disable() : api.enable(); },
    toggleUI(force) {
      const open = force != null ? force : !panel;
      if (open && !panel) { if (document.body) buildPanel(); }
      else if (!open && panel) {
        panel.remove(); panel = null; aircraftBox = null; refreshers.length = 0; listening = null; renderBinds = () => {};
        clearInterval(panelTimer);
      }
    },
    showMarkers(on = true) {
      const scene = getScene();
      if (!scene) return;
      if (on && !markers) {
        markers = scene.primitives.add(new Cesium.PointPrimitiveCollection());
        for (let i = 0; i < MAX_SPOTS; i++) {
          markers.add({ pixelSize: 9, color: Cesium.Color.MAGENTA, show: false, disableDepthTestDistance: Number.POSITIVE_INFINITY });
          markers.add({ pixelSize: 7, color: Cesium.Color.CYAN, show: false, disableDepthTestDistance: Number.POSITIVE_INFINITY });
        }
      } else if (!on && markers) {
        try { scene.primitives.remove(markers); } catch (e) {}
        markers = null;
      }
    },
    currentLayout() {
      const inst = geofs.aircraft.instance;
      return Object.assign({ id: String(inst.id) }, layoutFor(inst, Number(inst.boundingSphereRadius) || 20));
    },
    saveAircraft(layout) {
      const id = String(geofs.aircraft.instance.id);
      const l = normalizeLayout(layout || settings.perAircraft[id]);
      if (!l) { console.warn(LOG, 'nothing to save for aircraft', id); return; }
      savedLayouts[id] = clone({ lamps: l.lamps, headlightIntensity: l.headlightIntensity });
      saveJSON(AIRCRAFT_KEY, savedLayouts);
      delete settings.perAircraft[id];
      console.log(LOG, 'saved headlight layout for aircraft', id);
      return savedLayouts[id];
    },
    clearAircraft(id) {
      id = String(id != null ? id : geofs.aircraft.instance.id);
      delete savedLayouts[id]; delete settings.perAircraft[id];
      saveJSON(AIRCRAFT_KEY, savedLayouts);
    },
    exportAircraft() {
      const out = {};
      for (const id of Object.keys(AIRCRAFT_LAYOUTS)) out[id] = { lamps: AIRCRAFT_LAYOUTS[id].lamps, headlightIntensity: AIRCRAFT_LAYOUTS[id].headlightIntensity };
      return JSON.stringify(Object.assign(out, savedLayouts), null, 2);
    },
    rescan() { lastLightsRef = null; lastScan = 0; warnedNoLights = false; },
    debug() {
      let lay = null;
      try { lay = api.currentLayout(); } catch (e) {}
      let last = null;
      try { const pps = getScene().postProcessStages; last = pps.get(pps.length - 1) === stage; } catch (e) {}
      return {
        version: VERSION, enabled: settings.enabled, stageAttached: !!stage, stageIsLast: last, reattached: readds,
        pointLights: lightList.length, activePoints: count, realHeadlights: spotList.length,
        headlightMode: settings.headlightMode, activeSpots: spotCount, switches: Object.assign({}, settings.switches),
        frameSource: stale.on ? 'llaLocation+htr (model matrix stale)' : 'model matrix',
        aircraftId: lay && lay.id, layoutSource: lay && lay.source, lamps: lay && lay.lamps.length,
        frame: (() => { try { const f = getAircraftFrame(); return f && { fromModelMatrix: f.hasMatrix, radius: f.radius, axisFix: f.axisFix }; } catch (e) { return String(e); } })(),
        lightsOn: (() => { try { return lightsShouldBeOn(); } catch (e) { return String(e); } })(),
        gear: (() => { try { const up = gearRetracted(); return { value: gearCal.value, downValue: gearCal.downVal, retracted: up }; } catch (e) { return String(e); } })(),
        cesium: window.Cesium && Cesium.VERSION, modernGLSL: cesiumIsModern(),
      };
    },
    toggleSwitch,
    destroy() {
      removeStage();
      clearInterval(watchdog);
      clearInterval(padTimer);
      restoreHidden();
      try { if (preRenderRemover) preRenderRemover(); } catch (e) {}
      api.toggleUI(false);
      try { api.showMarkers(false); } catch (e) {}
      if (renderErrorRemover) { try { renderErrorRemover(); } catch (e) {} }
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUpOrPress, true);
      window.removeEventListener('keypress', onKeyUpOrPress, true);
    },
  };
  window.geofsLightsLite = api;

  // ------------------------------------------------------------------
  // Boot: wait for GeoFS, then give it time to finish setting up its own rendering
  // ------------------------------------------------------------------
  function ready() {
    return window.Cesium && Cesium.PostProcessStage && window.geofs && geofs.api &&
      geofs.api.viewer && geofs.api.viewer.scene && geofs.aircraft && geofs.aircraft.instance;
  }

  let tries = 0;
  const boot = setInterval(() => {
    if (!ready()) {
      if (++tries > 480) { clearInterval(boot); console.warn(LOG, 'GeoFS not found, giving up.'); }
      return;
    }
    clearInterval(boot);
    try {
      initArrays();
      const scene = getScene();
      renderErrorRemover = scene.renderError.addEventListener(onRenderError);
      preRenderRemover = scene.preRender.addEventListener(enforceSwitches);
      // Wait ~90 rendered frames so GeoFS has added its own post-processing first
      let frames = 0, started = false;
      const remove = scene.postRender.addEventListener(() => {
        if (started || ++frames < 90) return;
        started = true;
        try { remove(); } catch (e) {}
        if (settings.enabled) addStage();
        startWatchdog();
        console.log(LOG, VERSION, 'loaded. Alt+H settings panel. Cesium', Cesium.VERSION);
      });
    } catch (e) {
      console.error(LOG, 'failed to start:', e);
    }
  }, 500);
})();
// ==UserScript==
// @name         GeoFS Taxiway Lights
// @version      1.0
// @description  Adds taxiway lights using OSM data (https://www.openstreetmap.org/copyright)
// @author       GGamerGGuy
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
// @downloadURL  https://github.com/tylerbmusic/GeoFS-Taxiway-Lights/raw/refs/heads/main/userscript.js
// @updateURL    https://github.com/tylerbmusic/GeoFS-Taxiway-Lights/raw/refs/heads/main/userscript.js
// ==/UserScript==
(function() {
    'use strict';
    let twLM; //The addon's GMenu instance
    window.twLLogging = false; //Used for debugging
    window.twLights = [];
    window.errs = 0;
    window.twLC = {
        oldChunks: [],
        newChunks: [],
        toAdd: [],
        toRemove: []
    };
    window.taxiwayList = [];
    window.taxiwaysReady = false;
    window.twRemoverInit = false;

    // Web Worker for optimized taxiway calculations
    const workerCode = `
        let taxiwayList = [];
        let twInterval = {g: ${localStorage.getItem("twLGDist") || 15}, b: ${localStorage.getItem("twLBDist") || 38}};
        let twWidth = ${localStorage.getItem("twLWidth") || 12};
        let doLogging = ${window.twLLogging};

        // Fast bounding-box check before performing trigonometrically heavy LLA calculations
        function fastDistCheck(lat1, lon1, lat2, lon2, maxMeters) {
            const latDiff = Math.abs(lat1 - lat2);
            const lonDiff = Math.abs(lon1 - lon2);
            const maxDeg = maxMeters * 0.00002; // ~1m = 0.000009 degrees lat
            if (latDiff > maxDeg || lonDiff > maxDeg) return false;

            return llaDistanceInMeters([lat1, lon1, 0], [lat2, lon2, 0]) < maxMeters;
        }

        function llaDistanceInMeters(pos1, pos2) {
            const lat1 = pos1[0] * Math.PI / 180;
            const lon1 = pos1[1] * Math.PI / 180;
            const lat2 = pos2[0] * Math.PI / 180;
            const lon2 = pos2[1] * Math.PI / 180;
            const dLat = lat2 - lat1;
            const dLon = lon2 - lon1;
            const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
            return 6378137 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        }

        function calculateBearing(lon1, lat1, lon2, lat2) {
            const dLon = (lon2 - lon1) * Math.PI / 180;
            const lat1Rad = lat1 * Math.PI / 180;
            const lat2Rad = lat2 * Math.PI / 180;
            const y = Math.sin(dLon) * Math.cos(lat2Rad);
            const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) - Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLon);
            return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        }

        function calculateOffsetPoint(lon, lat, bearing, offsetDistance) {
            const R = 6378137;
            const bearingRad = (bearing + 90) * Math.PI / 180;
            const dLat = offsetDistance * Math.cos(bearingRad) / R;
            const dLon = offsetDistance * Math.sin(bearingRad) / (R * Math.cos(Math.PI * lat / 180));
            const degFactor = 180 / Math.PI;
            return {
                lonPlus: lon + dLon * degFactor,
                latPlus: lat + dLat * degFactor,
                lonMinus: lon - dLon * degFactor,
                latMinus: lat - dLat * degFactor
            };
        }

        function interpolatePoints(start, end, interval, extra = null) { //Extra allows for additional data to be attributed to each point (e.g., an ID)
            const [lon1, lat1] = start;
            const [lon2, lat2] = end;
            const distance = llaDistanceInMeters([lat1, lon1], [lat2, lon2]);
            const numPoints = Math.max(Math.floor(distance / interval), 1);
            const interpolated = [];
            for (let i = 0; i <= numPoints; i++) {
                const ratio = i / numPoints;
                if (extra) {
                    interpolated.push([
                        lon1 + (lon2 - lon1) * ratio,
                        lat1 + (lat2 - lat1) * ratio,
                        0,
                        extra
                    ]);
                } else {
                    interpolated.push([
                        lon1 + (lon2 - lon1) * ratio,
                        lat1 + (lat2 - lat1) * ratio,
                        0
                    ]);
                }
            }
            return interpolated;
        }

        const GRID_CELL_SIZE = 1E-5 * twWidth; // ~10m spatial cell size

        function getTaxiwayData(bounds) {
            const bds = bounds.split(", ").map(Number);
            const cbds = [bds[0] - 0.0002, bds[1] - 0.0002, bds[2] + 0.0002, bds[3] + 0.0002];

            const data = [];
            for (let mWay of taxiwayList) {
                if (!mWay.nodes || mWay.nodes.length <= 1) continue;
                for (let node of mWay.nodes) {
                    if (node[0] > cbds[1] && node[0] < cbds[3] && node[1] > cbds[0] && node[1] < cbds[2]) {
                        data.push(mWay);
                        break;
                    }
                }
            }

            const centerlinePoints = [];
            const denseCLPoints = []; //A much denser set of points that represents the taxiway centerline rather than the lights themselves
            for (let way of data) {
                const interval = twInterval.g;
                for (let i = 0; i < way.nodes.length - 1; i++) {
                    centerlinePoints.push(...interpolatePoints(way.nodes[i], way.nodes[i + 1], interval));
                    denseCLPoints.push(...interpolatePoints(way.nodes[i], way.nodes[i + 1], 3, way.id));
                }
            }

            // 1. CENTERLINE DEDUPLICATION & SPATIAL HASHING
            const clGrid = new Map();
            const clGrid2 = new Map();
            const uniqueCLSet = new Set();
            const uniqueCLSet2 = new Set();
            const filteredCenterline = [];

            for (let pt of centerlinePoints) {
                let keyStr = \`\${pt[0]},\${pt[1]}\`;
                if (uniqueCLSet.has(keyStr)) continue;

                let cellX = Math.floor(pt[1] / GRID_CELL_SIZE);
                let cellY = Math.floor(pt[0] / GRID_CELL_SIZE);
                let isClose = false;

                gridLoop:
                for (let dx = -1; dx <= 1; dx++) {
                    for (let dy = -1; dy <= 1; dy++) {
                        const neighbors = clGrid.get(\`\${cellX + dx},\${cellY + dy}\`);
                        if (neighbors) {
                            for (let nPt of neighbors) {
                                if (fastDistCheck(pt[1], pt[0], nPt[1], nPt[0], twInterval.g * 0.5)) {
                                    isClose = true;
                                    break gridLoop;
                                }
                            }
                        }
                    }
                }

                let mainKey = \`\${cellX},\${cellY}\`;
                if (!isClose) {
                    uniqueCLSet.add(keyStr);
                    filteredCenterline.push(pt);

                    if (!clGrid.has(mainKey)) clGrid.set(mainKey, []);
                    clGrid.get(mainKey).push(pt);
                }
            }
            for (let pt of denseCLPoints) {
                let keyStr = \`\${pt[0]},\${pt[1]}\`;
                if (uniqueCLSet2.has(keyStr)) continue;
                let cellX = Math.floor(pt[1] / GRID_CELL_SIZE);
                let cellY = Math.floor(pt[0] / GRID_CELL_SIZE);
                let mainKey = \`\${cellX},\${cellY}\`;
                uniqueCLSet2.add(keyStr);
                if (!clGrid2.has(mainKey)) clGrid2.set(mainKey, []);
                clGrid2.get(mainKey).push(pt);
            }

            // 2. GENERATE TAXIWAY EDGES & CLEAR AWAY FROM CENTERLINE
            const taxiwayEdges = [];
            for (let way of data) {
                const edgePoints = [];
                const interval = twInterval.b;

                for (let i = 0; i < way.nodes.length - 1; i++) {
                    const segmentPoints = interpolatePoints(way.nodes[i], way.nodes[i + 1], interval);
                    const bearing = calculateBearing(way.nodes[i][0], way.nodes[i][1], way.nodes[i + 1][0], way.nodes[i + 1][1]);
                    const offset = twWidth;

                    const interpolatedEdgePoints = segmentPoints.map(([lon, lat, alt]) => {
                        const offsetPoints = calculateOffsetPoint(lon, lat, bearing, offset);
                        let plus = [offsetPoints.lonPlus, offsetPoints.latPlus, alt];
                        let minus = [offsetPoints.lonMinus, offsetPoints.latMinus, alt];

                        const cellXPlus = Math.floor(offsetPoints.latPlus / GRID_CELL_SIZE);
                        const cellYPlus = Math.floor(offsetPoints.lonPlus / GRID_CELL_SIZE);
                        const cellXMinus = Math.floor(offsetPoints.latMinus / GRID_CELL_SIZE);
                        const cellYMinus = Math.floor(offsetPoints.lonMinus / GRID_CELL_SIZE);

                        // Check against centerline grid (80% clearance)
                        for (let dx = -3; dx <= 3; dx++) {
                            for (let dy = -3; dy <= 3; dy++) {
                                if (plus !== null) {
                                    const neighbors = clGrid2.get(\`\${cellXPlus + dx},\${cellYPlus + dy}\`);
                                    if (neighbors) {
                                        for (let nPt of neighbors) {
                                            if (fastDistCheck(offsetPoints.latPlus, offsetPoints.lonPlus, nPt[1], nPt[0], twWidth) && (way.id != nPt[3])) {
                                                plus = null;
                                                break;
                                            }
                                        }
                                    }
                                }
                                if (minus !== null) {
                                    const neighbors = clGrid2.get(\`\${cellXMinus + dx},\${cellYMinus + dy}\`);
                                    if (neighbors) {
                                        for (let nPt of neighbors) {
                                            if (fastDistCheck(offsetPoints.latMinus, offsetPoints.lonMinus, nPt[1], nPt[0], twWidth) && (way.id != nPt[3])) {
                                                minus = null;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        }
                        return [plus || [0, 0, 0], minus || [0, 0, 0]];
                    });

                    edgePoints.push(...interpolatedEdgePoints);
                }
                taxiwayEdges.push(edgePoints);
            }

            // 3. O(N) SPATIAL DEDUPLICATION FOR EDGE POINTS (Range stuff part 2)
            const edgeGrid = new Map();
            const uniqueEdgeSet = new Set();

            for (let p = 0; p < taxiwayEdges.length; p++) {
                for (let q = 0; q < taxiwayEdges[p].length; q++) {
                    const pair = taxiwayEdges[p][q];

                    // Left (Plus) Edge Point Check
                    if (pair[0][0] !== 0 || pair[0][1] !== 0) {
                        const ptL = pair[0];
                        const keyL = \`\${ptL[0]},\${ptL[1]}\`;
                        const cellX = Math.floor(ptL[1] / GRID_CELL_SIZE);
                        const cellY = Math.floor(ptL[0] / GRID_CELL_SIZE);
                        let isDuplicateL = uniqueEdgeSet.has(keyL);

                        if (!isDuplicateL) {
                            gridCheckL:
                            for (let dx = -1; dx <= 1; dx++) {
                                for (let dy = -1; dy <= 1; dy++) {
                                    const neighbors = edgeGrid.get(\`\${cellX + dx},\${cellY + dy}\`);
                                    if (neighbors) {
                                        for (let nPt of neighbors) {
                                            if (fastDistCheck(ptL[1], ptL[0], nPt[1], nPt[0], twInterval.b * 0.5)) {
                                                isDuplicateL = true;
                                                break gridCheckL;
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (isDuplicateL) {
                            taxiwayEdges[p][q][0] = [0, 0, 0];
                        } else {
                            uniqueEdgeSet.add(keyL);
                            const mainKey = \`\${cellX},\${cellY}\`;
                            if (!edgeGrid.has(mainKey)) edgeGrid.set(mainKey, []);
                            edgeGrid.get(mainKey).push(ptL);
                        }
                    }

                    // Right (Minus) Edge Point Check
                    if (pair[1][0] !== 0 || pair[1][1] !== 0) {
                        const ptR = pair[1];
                        const keyR = \`\${ptR[0]},\${ptR[1]}\`;
                        const cellX = Math.floor(ptR[1] / GRID_CELL_SIZE);
                        const cellY = Math.floor(ptR[0] / GRID_CELL_SIZE);
                        let isDuplicateR = uniqueEdgeSet.has(keyR);

                        if (!isDuplicateR) {
                            gridCheckR:
                            for (let dx = -1; dx <= 1; dx++) {
                                for (let dy = -1; dy <= 1; dy++) {
                                    const neighbors = edgeGrid.get(\`\${cellX + dx},\${cellY + dy}\`);
                                    if (neighbors) {
                                        for (let nPt of neighbors) {
                                            if (fastDistCheck(ptR[1], ptR[0], nPt[1], nPt[0], twInterval.b * 0.5)) {
                                                isDuplicateR = true;
                                                break gridCheckR;
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (isDuplicateR) {
                            taxiwayEdges[p][q][1] = [0, 0, 0];
                        } else {
                            uniqueEdgeSet.add(keyR);
                            const mainKey = \`\${cellX},\${cellY}\`;
                            if (!edgeGrid.has(mainKey)) edgeGrid.set(mainKey, []);
                            edgeGrid.get(mainKey).push(ptR);
                        }
                    }
                }
            }

            // 4. BOUNDS FILTERING
            const clPR = filteredCenterline.filter(c =>
                c[0] > bds[1] && c[0] < bds[3] && c[1] > bds[0] && c[1] < bds[2]
            );

            for (let c = 0; c < taxiwayEdges.length; c++) {
                for (let d = 0; d < taxiwayEdges[c].length; d++) {
                    const te = taxiwayEdges[c][d];
                    if (te[0][0] !== 0 && !(te[0][0] > bds[1] && te[0][0] < bds[3] && te[0][1] > bds[0] && te[0][1] < bds[2])) {
                        taxiwayEdges[c][d][0] = [0, 0, 0];
                    }
                    if (te[1][0] !== 0 && !(te[1][0] > bds[1] && te[1][0] < bds[3] && te[1][1] > bds[0] && te[1][1] < bds[2])) {
                        taxiwayEdges[c][d][1] = [0, 0, 0];
                    }
                }
            }

            return [clPR, taxiwayEdges];
        }

        self.onmessage = function(e) {
            if (e.data.type === "init") {
                taxiwayList = e.data.taxiwayList;
                twInterval = {g: e.data.gInterval || 15, b: e.data.bInterval || 38};
                twWidth = e.data.width || 10;
                doLogging = e.data.log || ${window.twLLogging};
            } else if (e.data.type === "getTaxiwayData") {
                self.postMessage({
                    id: e.data.id,
                    data: getTaxiwayData(e.data.bounds)
                });
            }
        };
    `;

    const worker = new Worker(URL.createObjectURL(new Blob([workerCode], {type: "application/javascript"})));
    let workerID = 0;
    const workerCallbacks = {};

    worker.onmessage = function(e) {
        if (workerCallbacks[e.data.id]) {
            workerCallbacks[e.data.id](e.data.data);
            delete workerCallbacks[e.data.id];
        }
    };

    window.getTaxiwayDataWorker = function(bounds) {
        return new Promise(resolve => {
            const id = workerID++;
            workerCallbacks[id] = resolve;
            worker.postMessage({type: "getTaxiwayData", id: id, bounds: bounds});
        });
    };

    if (!window.gmenu || !window.GMenu) {
        (window.twLLogging) && console.log("Taxiway Lights getting GMenu");
        fetch('https://raw.githubusercontent.com/tylerbmusic/GeoFS-Addon-Menu/refs/heads/main/addonMenu.js')
            .then(response => response.text())
            .then(script => {eval(script);})
            .then(() => {setTimeout(afterGMenu, 100);});
    } else afterGMenu()

    async function afterGMenu() {
        twLM = new window.GMenu("Taxiway Lights", "twL");
        twLM.addItem("Only turn on lights at night: ", "NightOnly", "checkbox", 0, "true");
        twLM.addItem("Update Interval (seconds): ", "UpdateInterval", "number", 0, "5");
        twLM.addItem("Green/Yellow Light Size: ", "GSize", "number", 0, "0.5");
        twLM.addItem("Blue Light Size: ", "BSize", "number", 0, "0.5");
        twLM.addItem("Distance Between Green Lights (m): ", "GDist", "number", 0, "15");
        twLM.addItem("Distance Between Blue Lights (m): ", "BDist", "number", 0, "38");
        twLM.addItem("Taxiway width (m): ", "Width", "number", 0, "12");
        twLM.addItem("Prefer this addon to default lights: ", "Four", "checkbox", 0, "true");
        (window.twLLogging) && console.log("TwL Enabled? " + twLM.get("Enabled"));
        setTimeout(() => {window.updateLights();}, 100*twLM.get("UpdateInterval"));
        //Reset settings upon 1.0 update since a lot has visually changed
        if (!twLM.get("UpdatedToOne")) {
            twLM.set("UpdatedToOne", true);
            twLM.set("UpdateInterval", 15);
            twLM.set("GSize", 0.5);
            twLM.set("BSize", 0.5);
        }
        //Update notification
        async function checkForUpdates() {
            let NAME = "Taxiway-Lights";
            let SPACEDNAME = "Taxiway Lights";
            let VERSION = "1.0";
            let LSNAME = "twL";
            let URL = "https://github.com/tylerbmusic/GeoFS-Taxiway-Lights";
            let a = await fetch('https://tylerbmusic.github.io/versions.json?t=' + Date.now());
            let b = await a.text();
            let newversion = JSON.parse(b)[NAME];
            if (localStorage.getItem(LSNAME + "U" + VERSION) !== "true") {
                localStorage.setItem(LSNAME + "U" + VERSION, "true");
                await fetch(`https://track.tylerbialowas-bard.workers.dev?event=${LSNAME}v${VERSION}`, {method: "HEAD"});
            }
            if (newversion !== VERSION && localStorage.getItem(LSNAME + "StopU" + newversion) !== "true") {
                if (confirm(`A new update for ${SPACEDNAME} is available at ${URL}\nCurrent version: v${VERSION}; New version: v${newversion}\nPress "OK" open update URL in new tab, or "Cancel" to skip this update.`)) {
                    window.open(URL);
                    console.log("OPENING " + URL);
                } else {
                    localStorage.setItem(LSNAME + "StopU" + newversion, true);
                }
            }
        }
        checkForUpdates();
        //ANONYMOUS TRACKING VIA CLOUDFLARE (I will never sell your data.)
        //What's being tracked: For each script, how many hits (page loads) it's had in the last 24 hours, how many total hits in the last 30 days, and how many unique users there are.
        //Why it's being tracked: I am curious to know how many people are using my addons.
        //To see the data, go to https://tylerbmusic.github.io/stats in a web browser.

        if (true) {
            const SCRIPT_NAME = "Taxiway_Lights";

            let userId = localStorage.getItem("myScriptUserId");

            if (!userId) {
                userId = crypto.randomUUID();
                localStorage.setItem("myScriptUserId", userId);
            }
            try {
                const response = await fetch("https://track.tylerbialowas-bard.workers.dev", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        script: SCRIPT_NAME,
                        userId: userId
                    }),
                });

                if (response.ok) {
                    console.log("Analytics event sent successfully");
                }
            } catch (error) {
                console.error("Failed to track event:", error);
            }
        }

        //Fetch the taxiway databases and store them into a global array
        let urls = ["https://raw.githubusercontent.com/tylerbmusic/GPWS-files_geofs/refs/heads/main/taxiways1.json", "https://raw.githubusercontent.com/tylerbmusic/GPWS-files_geofs/refs/heads/main/taxiways2.json"];
        window.taxiwayList = [];
        for (let url of urls) {
            let f = await (await fetch(url)).text();
            let j = JSON.parse(f);
            for (let way of j) {
                window.taxiwayList.push(way);
            }
        }

        // Send taxiway data to worker
        worker.postMessage({type: "init", taxiwayList: window.taxiwayList, gInterval: twLM.get("GDist"), bInterval: twLM.get("BDist"), width: twLM.get("Width"), log: window.twLLogging});

        (window.twLLogging) && console.log("TWL finished loading taxiways.");
        window.taxiwaysReady = true;
    }

    function fpe(num) {
        return Number(num.toFixed(3));
    }

    window.updateLights = async function() {
        if (window.geofs.cautiousWithTerrain == false && twLM.get("Enabled") && (!window.geofs.airports || twLM.get("Four"))) {
            if (window.geofs.airports && window.geofs.airports.simple3DTileProvider) { //Remove the 4.0 default taxiway lights
                window.geofs.airports.simple3DTileProvider.destroy();
                window.geofs.airports.simple3DTileProvider = null;
                window.geofs.airports.taxiwayLightBillboardOptions.distanceDisplayCondition.far = 1E-5;
            }
            //Make the lights only visible at night, unless the setting is turned off
            if (window.$ && !window.twRemoverInit) {
                window.twRemoverInit = true;
                let f = () => {
                    for (let c in window.twLights) {
                        for (let l in window.twLights[c]) {
                            window.twLights[c][l].show = (window.geofs.isNight || !twLM.get("NightOnly"));
                        }
                    }
                }
                window.$("body").on("nightChange", f); //jQuery thing taken from geofs.js
            }

            let chunkSize = 0.02;
            let renderDist = 4;
            function chunkTick() {
                //Chunks creation
                let lla = window.geofs.aircraft.instance.llaLocation;
                window.twLC.newChunks = [];
                for (let v = -renderDist; v <= renderDist; v++) {
                    let arr = [];
                    for (let h = -renderDist; h <= renderDist; h++) {
                        arr.push({min: [fpe(Math.floor(lla[0]/chunkSize)*chunkSize + v*chunkSize), fpe(Math.floor(lla[1]/chunkSize)*chunkSize + h*chunkSize)], max: [fpe(Math.floor(lla[0]/chunkSize)*chunkSize + (v+1)*chunkSize), fpe(Math.floor(lla[1]/chunkSize)*chunkSize + (h+1)*chunkSize)]});
                    }
                    window.twLC.newChunks.push(arr);
                }
                //Testing new/old chunks
                if (JSON.stringify(window.twLC.newChunks) == JSON.stringify(window.twLC.oldChunks)) {
                    return;
                }
                window.twLC.toAdd = [];
                window.twLC.toRemove = [];
                //To Add
                for (let a = 0; a < window.twLC.newChunks.length; a++) {
                    for (let b = 0; b < window.twLC.newChunks.length; b++) {
                        if (JSON.stringify(window.twLC.oldChunks).indexOf(JSON.stringify(window.twLC.newChunks[a][b])) == -1) {
                            window.twLC.toAdd.push([a,b]);
                        }
                        if ((window.twLC.oldChunks[a] && window.twLC.oldChunks[a][b]) && JSON.stringify(window.twLC.newChunks).indexOf(JSON.stringify(window.twLC.oldChunks[a][b])) == -1) {
                            window.twLC.toRemove.push([a,b]);
                        }
                    }
                }
                for (let f in window.twLC.toRemove) {
                    let bds = window.twLC.oldChunks[window.twLC.toRemove[f][0]][window.twLC.toRemove[f][1]];
                    let bound = `${fpe(bds.min[0])}, ${fpe(bds.min[1])}, ${fpe(bds.max[0])}, ${fpe(bds.max[1])}`;
                    for (let l in window.twLights[bound]) {
                        window.geofs.api.viewer.entities.remove(window.twLights[bound][l]);
                    }
                    delete window.twLights[bound];
                }
                function addTheStuff(e) {
                    if (e == window.twLC.toAdd.length) {
                        return;
                    }
                    (window.twLLogging) && console.log("adding " + e);
                    let bds = window.twLC.newChunks[window.twLC.toAdd[e][0]][window.twLC.toAdd[e][1]];
                    let bound = `${fpe(bds.min[0])}, ${fpe(bds.min[1])}, ${fpe(bds.max[0])}, ${fpe(bds.max[1])}`;
                    if (window.twLLogging && e == 45) {
                        console.log([window.twLC.newChunks, window.twLC.oldChunks]);
                    }
                    window.getTwD(bound, bound);
                    setTimeout(() => {addTheStuff(e+1)},300);
                }
                addTheStuff(0);
                window.twLC.oldChunks = window.twLC.newChunks;
            }
            chunkTick();
        } else if (!twLM.get("Enabled") || (window.geofs.airports && !twLM.get("Four"))) {
            window.lastBounds = "";
        }
        setTimeout(() => {window.updateLights();}, 1000*twLM.get("UpdateInterval"));
    }

    async function getTaxiwayData(bounds) {
        window.twLLogging && console.log("Getting Taxiway Data for bounds " + bounds);
        return await window.getTaxiwayDataWorker(bounds);
    }

    window.twLHeights = async function() {
        window.twLLogging && console.log("Resetting TWL Heights");
        for (let b in window.twLights) {
            for (let lt in window.twLights[b]) {
                let light = window.twLights[b][lt];
                let apos = window.geofs.getGroundAltitude(JSON.parse(light.id)).location;
                light.position = window.Cesium.Cartesian3.fromDegrees(apos[1], apos[0], apos[2] + Number(light.name));
            }
        }
    }

    window.getTwD = async function(bounds, id) {
        let gtd = await getTaxiwayData(bounds);
        if (!gtd) {
            return;
        }
        let centerline = gtd[0];
        let edges = gtd[1];
        //EDGES
        if (edges && edges.length && edges.length > 0) {
            edges.forEach(edge => {
                edge.forEach(([plus, minus]) => {
                    [plus, minus].forEach(epos => {
                        if (epos && (epos[0] || epos[1]) && !checkProximityToRunway(epos, 40)) {
                            const apos = window.geofs.getGroundAltitude([epos[1], epos[0], epos[2]]).location;
                            const pos = window.Cesium.Cartesian3.fromDegrees(apos[1], apos[0], apos[2] + 1); //Convert to Cartesian3 and set height AGL to 1m
                            if (!window.twLights[id]) {
                                window.twLights[id] = [];
                            }
                            window.twLights[id].push(
                                window.geofs.api.viewer.entities.add({
                                    position: pos,
                                    id: JSON.stringify(apos),
                                    name: "1",
                                    show: (window.geofs.isNight || !twLM.get("NightOnly")),
                                    billboard: {
                                        sizeInMeters: false,
                                        //heightReference: window.Cesium.HeightReference.RELATIVE_TO_GROUND,
                                        image: "https://tylerbmusic.github.io/GPWS-files_geofs/bluelight.png",
                                        scale: twLM.get("BSize") * (1 / window.geofs.api.renderingSettings.resolutionScale),
                                        scaleByDistance: {
                                            "near": 1,
                                            "nearValue": 0.5,
                                            "far": 300,
                                            "farValue": 0.05
                                        },
                                        translucencyByDistance: new window.Cesium.NearFarScalar(10e2, 1.0, 80e2, 0.01)
                                    },
                                })
                            );
                        }
                    });
                });
            });
        }
        //CENTERLINE
        var z = 0;
        if (centerline && centerline.length && centerline.length > 0) {
            centerline.forEach(epos => {
                if (epos && (epos[0] || epos[1])) {
                    z++;
                    const apos = window.geofs.getGroundAltitude([epos[1], epos[0], epos[2]]).location;
                    const pos = window.Cesium.Cartesian3.fromDegrees(apos[1], apos[0], apos[2] + 0.2); //Convert to Cartesian3 and set height AGL to 0.2m
                    const isNearRunway = checkProximityToRunway(epos, 100);
                    const lightImage = (z%2 == 0 && isNearRunway) ? "https://tylerbmusic.github.io/GPWS-files_geofs/yellowlight.png" : "https://tylerbmusic.github.io/GPWS-files_geofs/greenlight.png";
                    if (!window.twLights[id]) {
                        window.twLights[id] = [];
                    }
                    window.twLights[id].push(
                        window.geofs.api.viewer.entities.add({
                            position: pos,
                            id: JSON.stringify(apos),
                            name: "0.2",
                            show: (window.geofs.isNight || !twLM.get("NightOnly")),
                            billboard: {
                                sizeInMeters: false,
                                //heightReference: window.Cesium.HeightReference.RELATIVE_TO_GROUND,
                                eyeOffset: new window.Cesium.Cartesian3(0,0,-4),
                                image: lightImage,
                                scale: twLM.get("GSize") * (1 / window.geofs.api.renderingSettings.resolutionScale),
                                scaleByDistance: {
                                    "near": 1,
                                    "nearValue": 0.5,
                                    "far": 300,
                                    "farValue": 0.05
                                },
                                translucencyByDistance: new window.Cesium.NearFarScalar(100, 1.0, 40e2, 0.01)
                            },
                        })
                    );
                }
            });
        }
    };
    function interpolatePoints(start, end, interval) {
        const [lon1, lat1] = start;
        const [lon2, lat2] = end;
        const distance = window.geofs.utils.llaDistanceInMeters([lat1, lon1], [lat2, lon2]);
        const numPoints = Math.max(Math.floor(distance / interval), 1);
        const interpolated = [];
        for (let i = 0; i <= numPoints; i++) {
            const ratio = i / numPoints;
            const lon = lon1 + (lon2 - lon1) * ratio;
            const lat = lat1 + (lat2 - lat1) * ratio;
            interpolated.push([lon, lat, 0]);
        }
        return interpolated;
    }

    function checkProximityToRunway(pos, dist) {
        // Retrieve and cache nearest runway if not already cached
        if (!window.runwayThresholds || !window.rwThreshLastPos || window.geofs.utils.llaDistanceInMeters(window.rwThreshLastPos, [pos[1], pos[0]]) > 500) {
            window.runwayThresholds = [];
            window.rwThreshLastPos = [pos[1], pos[0]];
            for (var i in window.geofs.runways.nearRunways) {
                const nearestRunway = window.geofs.runways.nearRunways[i];
                const l0 = nearestRunway.threshold1;
                const l1 = nearestRunway.threshold2;
                window.runwayThresholds.push(interpolatePoints([l0[1], l0[0]], [l1[1], l1[0]], 5));
            }
        }

        const distSquared = (dist / 111000) ** 2;
        const posLon = pos[0];
        const posLat = pos[1];

        for (var v in window.runwayThresholds) {
            if (window.runwayThresholds[v].some(([lon, lat]) => {
                const deltaLon = lon - posLon;
                const deltaLat = lat - posLat;
                return deltaLon ** 2 + deltaLat ** 2 < distSquared;
            })) {
                return true;
            }
        }

        return false;
    }
})();
