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

    const provider = "esri";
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
            case "esri":   
                window.geofs.api.imageryProvider = new window.Cesium.UrlTemplateImageryProvider({
                    maximumLevel: 18,
                    hasAlphaChannel: false,
                    url: "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
                    credit: "Imagery: Esri, Maxar, Earthstar Geographics, and the GIS User Community"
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

            let rawYaw = 0;
            let hookedValues = null;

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
                if (v !== hookedValues && Object.getOwnPropertyDescriptor(v, 'yaw')?.configurable !== false) {
                    hookedValues = v;
                    rawYaw = v.yaw || 0;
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
// ==UserScript==
// @name         GeoFS LiverySelector
// @namespace    https://github.com/Itzmedev7/GEOFS-LiverySelector
// @version      3.6.3
// @description  Livery selector for GeoFS (fork maintained by Itzmedev7)
// @author       Itzmedev7 (based on GEOFS-LiverySelector by kolos26)
// @match        https://www.geo-fs.com/geofs.php*
// @match        https://*.geo-fs.com/geofs.php*
// @icon         https://raw.githubusercontent.com/Itzmedev7/GEOFS-LiverySelector/main/liveryselector-logo-small.svg
// @grant        none
// @run-at       document-idle
// ==/UserScript==

'use strict';
const githubRepo = 'https://raw.githubusercontent.com/Itzmedev7/GEOFS-LiverySelector/main';
let jsDelivr = 'https://cdn.jsdelivr.net/gh/Itzmedev7/GEOFS-LiverySelector@main';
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
    // wait until GeoFS has finished building its UI (needed when running as a userscript)
    while (!(window.geofs && geofs.version && window.executeOnEventDone && window.multiplayer && document.querySelector('.geofs-ui-left') && document.querySelector('.geofs-ui-bottom'))) {
        await new Promise(r => setTimeout(r, 500));
    }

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
                href: 'https://github.com/Itzmedev7/GEOFS-LiverySelector/releases/latest',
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
        <a href="https://github.com/Itzmedev7/GEOFS-LiverySelector/tree/main/tutorial" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Open Tutorial</button></a><br/>
        <a href="https://discord.gg/2tcdzyYaWU" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Join Our Discord</button></a><br/>
        <a href="https://github.com/Itzmedev7/GEOFS-LiverySelector" target="_blank"><button class="mdl-button mdl-js-button mdl-button--raised mdl-button">Visit our Github page</button></a><br/>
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

    return liveryButton;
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
