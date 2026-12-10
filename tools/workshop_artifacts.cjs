const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const text = value => {
  const str = String(value ?? "");
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(str)) throw new Error("Invalid XML control character in workshop text.");
  return str.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
};
const sha = value => crypto.createHash("sha256").update(value).digest("hex");
function csv(rows) {
  if (!rows.length) return "";
  const columns = Object.keys(rows[0]);
  const cell = value => {
    let valueText = String(value ?? "");
    if (/^\s*[=+\-@]|^[\t\r]/.test(valueText)) valueText = "'" + valueText;
    return '"' + valueText.replace(/"/g, '""') + '"';
  };
  return [columns.map(cell).join(","), ...rows.map(row => columns.map(c => cell(row[c])).join(","))].join("\r\n") + "\r\n";
}
function html(briefing) {
  const sections = briefing.evidence.map(item => `<section><h2>${text(item.title)}</h2><p>${text(item.description)}</p>
    <p>${item.rowCount} rows${item.potentiallyTruncated ? " - LIST MAY BE TRUNCATED" : ""}</p>
    <table><thead><tr>${Object.keys(item.rows[0] || {}).map(c => `<th>${text(c)}</th>`).join("")}</tr></thead>
    <tbody>${item.rows.map(row => `<tr>${Object.values(row).map(value => `<td>${text(value)}</td>`).join("")}</tr>`).join("")}</tbody></table></section>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${text(briefing.workshop.toUpperCase())} workshop evidence</title>
    <style>body{font-family:Segoe UI,sans-serif;margin:2rem}table{border-collapse:collapse;font-size:12px}td,th{border:1px solid #ccc;padding:5px;max-width:24rem;overflow-wrap:anywhere}section{margin-bottom:2rem}thead{background:#e8eef8}@media print{section{break-before:page}}</style></head>
    <body><h1>Spyglass Coach - ${text(briefing.workshop.toUpperCase())} - ${text(briefing.client)}</h1>
    <p>${text(briefing.reviewStatus)}</p><p>Snapshot: ${text(briefing.snapshotBuiltAt)} - group: ${text(briefing.variables.machinegroup)}</p>
    <a href="${text(briefing.sourceDashboard)}">Source dashboard (current view, not immutable historical evidence)</a>
    <ul>${briefing.limitations.map(t => `<li>${text(t)}</li>`).join("")}</ul>${sections}</body></html>`;
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let value = n;
  for (let i = 0; i < 8; i++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});
const crc32 = buffer => {
  let value = 0xffffffff;
  for (const byte of buffer) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
};
function zip(entries) {
  const local = [], directory = [];
  let offset = 0;
  if (entries.length > 65535) throw new Error("Workshop package exceeds ZIP32 entry limit.");
  for (const [name, content] of entries) {
    const filename = Buffer.from(name);
    const data = Buffer.from(content);
    const compressed = zlib.deflateRawSync(data);
    const checksum = crc32(data);
    const header = Buffer.alloc(30);
    // Fixed ZIP timestamps make repeated renders byte-identical.
    header.writeUInt32LE(0x04034b50); header.writeUInt16LE(20, 4); header.writeUInt16LE(8, 8);
    header.writeUInt16LE(33, 12); header.writeUInt32LE(checksum, 14);
    header.writeUInt32LE(compressed.length, 18); header.writeUInt32LE(data.length, 22); header.writeUInt16LE(filename.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(33, 14); central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28);
    central.writeUInt32LE(offset, 42);
    local.push(header, filename, compressed); directory.push(central, filename);
    offset += header.length + filename.length + compressed.length;
    if (offset > 0xffffffff) throw new Error("Workshop package exceeds ZIP32 size limit.");
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, central, end]);
}
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const group = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const relationships = items => `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target, external]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}" Target="${text(target)}"${external ? ' TargetMode="External"' : ""}/>`).join("")}</Relationships>`;
function box(id, name, x, y, width, height, lines, size = 1600, color = "FFFFFF", fill, link) {
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${text(name)}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>
    <p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${width}" cy="${height}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
    ${fill ? `<a:solidFill><a:srgbClr val="${fill}"/></a:solidFill>` : "<a:noFill/>"}<a:ln><a:noFill/></a:ln></p:spPr>
    <p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>${lines.map(line => `<a:p><a:r><a:rPr lang="en-US" sz="${size}"><a:solidFill><a:srgbClr val="${color}"/></a:solidFill>${link ? '<a:hlinkClick r:id="rId2"/>' : ""}</a:rPr><a:t xml:space="preserve">${text(line)}</a:t></a:r><a:endParaRPr lang="en-US"/></a:p>`).join("")}</p:txBody></p:sp>`;
}
function powerpoint(briefing) {
  if (!["saw", "vpw"].includes(briefing.workshop) || !Array.isArray(briefing.evidence)) throw new Error("Invalid workshop evidence pack.");
  if (!/^http:\/\/127\.0\.0\.1:3300\/d\/[\w-]+\?/.test(briefing.sourceDashboard)) throw new Error("Unexpected workshop source dashboard URL.");
  const slides = [{
    title: briefing.workshop === "saw" ? "Solution Alignment Workshop" : "Vulnerability Prioritization Workshop",
    lines: [briefing.client, "EVIDENCE DRAFT - COACH APPROVAL REQUIRED", `Snapshot: ${briefing.snapshotBuiltAt}`,
      `Device group: ${briefing.variables.machinegroup}`, ...briefing.limitations], evidence: null
  }];
  for (const item of briefing.evidence) {
    if (item.rowCount !== item.rows.length) throw new Error("Workshop row count does not match captured evidence.");
    const columns = Object.keys(item.rows[0] || {});
    const lines = item.rows.map(row => columns.map(c => `${c}: ${String(row[c] ?? "Unknown")}`).join(" | "));
    slides.push({ title: item.title, lines: [
      item.description || "Recorded evidence", `${item.rowCount} rows${item.potentiallyTruncated ? " - SOURCE LIST MAY BE TRUNCATED" : ""}`,
      ...lines.slice(0, 8).map(line => line.length > 220 ? line.slice(0, 217) + "..." : line),
      item.rowCount > 8 || lines.some(line => line.length > 220) ? "Slide preview is abbreviated. Complete captured rows are in the companion HTML/CSV evidence." : ""
    ].filter(Boolean), evidence: item });
  }
  const theme = `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Spyglass Draft">
    <a:themeElements><a:clrScheme name="Spyglass">
    ${[["dk1","172B4D"],["lt1","FFFFFF"],["dk2","243B53"],["lt2","E8EEF8"],["accent1","00B3E2"],["accent2","3274D9"],["accent3","3D8B40"],["accent4","E0752D"],["accent5","8F3BB8"],["accent6","6E7079"],["hlink","00B3E2"],["folHlink","8F3BB8"]].map(([n,c]) => `<a:${n}><a:srgbClr val="${c}"/></a:${n}>`).join("")}
    </a:clrScheme><a:fontScheme name="Spyglass"><a:majorFont><a:latin typeface="Aptos Display"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont>
    <a:minorFont><a:latin typeface="Aptos"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
    <a:fmtScheme name="Spyglass"><a:fillStyleLst>${"<a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill>".repeat(3)}</a:fillStyleLst>
    <a:lnStyleLst>${'<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>'.repeat(3)}</a:lnStyleLst>
    <a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst>
    <a:bgFillStyleLst>${"<a:solidFill><a:schemeClr val=\"phClr\"/></a:solidFill>".repeat(3)}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
  const entries = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
      <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
      <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
      <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
      <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
      <Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>
      ${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`],
    ["_rels/.rels", relationships([["rId1", "officeDocument", "ppt/presentation.xml"]])],
    ["ppt/presentation.xml", `<p:presentation ${NS}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
      <p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256+i}" r:id="rId${i+2}"/>`).join("")}</p:sldIdLst><p:sldSz cx="12192000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`],
    ["ppt/_rels/presentation.xml.rels", relationships([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ...slides.map((_, i) => [`rId${i+2}`, "slide", `slides/slide${i+1}.xml`])])],
    ["ppt/slideMasters/slideMaster1.xml", `<p:sldMaster ${NS}><p:cSld><p:spTree>${group}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
      <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`],
    ["ppt/slideMasters/_rels/slideMaster1.xml.rels", relationships([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]])],
    ["ppt/slideLayouts/slideLayout1.xml", `<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${group}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`],
    ["ppt/slideLayouts/_rels/slideLayout1.xml.rels", relationships([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]])],
    ["ppt/theme/theme1.xml", theme]
  ];
  for (const [i, slide] of slides.entries()) {
    const footer = `DRAFT | ${briefing.snapshotBuiltAt} | ${i+1}/${slides.length}`;
    entries.push([`ppt/slides/slide${i+1}.xml`, `<p:sld ${NS}><p:cSld><p:bg><p:bgPr><a:solidFill><a:srgbClr val="172B4D"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
      <p:spTree>${group}
      ${box(2, "Spyglass branding", 450000, 170000, 11200000, 380000, ["SPYGLASS COACH - WORKSHOP EVIDENCE"], 1800, "00B3E2")}
      ${box(3, "Title", 450000, 650000, 11200000, 750000, [slide.title], 3000)}
      ${box(4, "Evidence", 450000, 1500000, 11200000, 4400000, slide.lines, 1400)}
      ${box(5, "Draft and provenance", 450000, 6050000, 8500000, 500000, [footer], 1100, "B8C7DB")}
      ${box(6, "Source dashboard", 9200000, 6050000, 2500000, 500000, ["Open current dashboard"], 1100, "00B3E2", undefined, true)}
      </p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`,
      ]);
    entries.push([`ppt/slides/_rels/slide${i+1}.xml.rels`, relationships([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
      ["rId2", "hyperlink", briefing.sourceDashboard, true]])]);
  }
  return zip(entries);
}
function publish(root, briefing, assets) {
  const names = Object.keys(assets);
  if (!names.length || names.some(name => !/^[a-z0-9][a-z0-9.-]*$/.test(name))) throw new Error("Invalid workshop artifact filename.");
  const files = Object.fromEntries(names.sort().map(name => [name, { sha256: sha(assets[name]), bytes: Buffer.byteLength(assets[name]) }]));
  const manifest = { formatVersion: 1, client: briefing.client, workshop: briefing.workshop, snapshotBuiltAt: briefing.snapshotBuiltAt,
    snapshotSha256: briefing.snapshotSha256, reviewStatus: briefing.reviewStatus, variables: briefing.variables, files };
  const serialized = JSON.stringify(manifest, null, 2);
  const version = sha(serialized);
  const destination = path.join(root, version);
  fs.mkdirSync(root, { recursive: true });
  if (fs.existsSync(destination)) {
    if (fs.readFileSync(path.join(destination, "manifest.json"), "utf8") !== serialized)
      throw new Error("Immutable workshop manifest mismatch.");
    for (const name of names) if (sha(fs.readFileSync(path.join(destination, name))) !== files[name].sha256)
      throw new Error(`Immutable workshop artifact mismatch: ${name}`);
  } else {
    const staging = path.join(root, ".staging-" + crypto.randomUUID());
    fs.mkdirSync(staging);
    try {
      for (const name of names) fs.writeFileSync(path.join(staging, name), assets[name]);
      fs.writeFileSync(path.join(staging, "manifest.json"), serialized);
      fs.renameSync(staging, destination);
    } catch (error) {
      for (const name of [...names, "manifest.json"]) {
        const file = path.join(staging, name);
        if (fs.existsSync(file)) fs.unlinkSync(file);
      }
      if (fs.existsSync(staging)) fs.rmdirSync(staging);
      throw error;
    }
  }
  const pointer = path.join(root, ".latest-" + crypto.randomUUID() + ".tmp");
  try {
    fs.writeFileSync(pointer, JSON.stringify({ version, snapshotBuiltAt: briefing.snapshotBuiltAt, reviewStatus: briefing.reviewStatus, variables: briefing.variables }, null, 2));
    fs.renameSync(pointer, path.join(root, "latest.json"));
  } finally {
    if (fs.existsSync(pointer)) fs.unlinkSync(pointer);
  }
  return destination;
}
module.exports = { csv, html, powerpoint, publish };
