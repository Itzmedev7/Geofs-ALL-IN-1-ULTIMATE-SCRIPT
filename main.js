// ==UserScript==
// @name         GeoFS Landing Stats
// @version      0.4.6
// @description  Adds some landing statistics to GeoFS
// @author       Itzmedev
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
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
}), 1000);// ==UserScript==
// @name         Geo-FS Pushback
// @version      1
// @description  Adds pushback to Geo-FS
// @author       Itzmedev7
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
// @name         Better Resolution Terrain
// @version      2026-12-18
// @description  AD Block + Google Scenery
// @author       Itzmedev7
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
//          GeoFS Better Turning Radius 
//     http://tampermonkey.net/
//       1.5
//   Hard-locks 165-deg taxiing, 130kt Takeoff, and 125kt Stall floor.
//        Itzmedev7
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
// @name         GeoFS Taxiway Lights
// @version      1
// @description  Adds taxiway lights 
// @author       Itzmedev7
// @match        https://geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=geo-fs.com
// @grant        none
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
