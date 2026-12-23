self.onmessage = function (e) {
    var r = { pong: e.data, url: self.location.href };
    try {
        importScripts('../lib/xlsx.bundle.js');
        r.xlsx = typeof XLSX;
        r.version = XLSX && XLSX.version;
        r.aoa = typeof (XLSX && XLSX.utils && XLSX.utils.aoa_to_sheet);
    } catch (err) { r.importErr = String(err && err.message || err); }
    postMessage(r);
};
