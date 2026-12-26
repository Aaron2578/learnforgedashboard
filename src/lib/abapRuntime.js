// In-browser SAP ABAP S/4HANA transpiler & OpenSQL SQLite runtime powered by @abaplint
let cachedSqlite = null;
let cachedSqlitePromise = null;
let cachedRuntimeMod = null;
let cachedTranspilerMod = null;
let cachedSqliteDbClass = null;

function buildTableXml(tabname, description, fields) {
  const fieldXml = fields
    .map(
      (f) => `    <DD03P>
     <FIELDNAME>${f.name}</FIELDNAME>
     ${f.key ? "<KEYFLAG>X</KEYFLAG>" : ""}
     <INTTYPE>${f.inttype || "C"}</INTTYPE>
     <INTLEN>${String(f.len || 10).padStart(6, "0")}</INTLEN>
     <DATATYPE>${f.datatype || "CHAR"}</DATATYPE>
     <LENG>${String(f.len || 10).padStart(6, "0")}</LENG>
     ${f.decimals ? `<DECIMALS>${String(f.decimals).padStart(6, "0")}</DECIMALS>` : ""}
    </DD03P>`
    )
    .join("\n");

  return `<?xml version="1.0" encoding="utf-8"?>
<abapGit version="v1.0.0" serializer="LCL_OBJECT_TABL" serializer_version="v1.0.0">
 <asx:abap xmlns:asx="http://www.sap.com/abapxml" version="1.0">
  <asx:values>
   <DD02V>
    <TABNAME>${tabname}</TABNAME>
    <DDLANGUAGE>E</DDLANGUAGE>
    <TABCLASS>TRANSP</TABCLASS>
    <DDTEXT>${description}</DDTEXT>
    <EXCLASS>1</EXCLASS>
   </DD02V>
   <DD03P_TABLE>
${fieldXml}
   </DD03P_TABLE>
  </asx:values>
 </asx:abap>
</abapGit>`;
}

export const SAP_DDIC_TABLES = [
  {
    name: "MARA",
    module: "MM / Logistics",
    description: "General Material Data",
    fields: [
      { name: "MATNR", key: true, len: 18, label: "Material Number" },
      { name: "MTART", len: 4, label: "Material Type" },
      { name: "MATKL", len: 9, label: "Material Group" },
      { name: "MEINS", len: 3, label: "Base Unit" },
      { name: "NTGEW", inttype: "P", datatype: "QUAN", len: 13, decimals: 3, label: "Net Weight" },
    ],
  },
  {
    name: "MAKT",
    module: "MM / Logistics",
    description: "Material Descriptions",
    fields: [
      { name: "MATNR", key: true, len: 18, label: "Material Number" },
      { name: "SPRAS", key: true, len: 1, label: "Language Key" },
      { name: "MAKTX", len: 40, label: "Material Description" },
    ],
  },
  {
    name: "KNA1",
    module: "SD / Business Partner",
    description: "Customer Master General Data",
    fields: [
      { name: "KUNNR", key: true, len: 10, label: "Customer Number" },
      { name: "LAND1", len: 3, label: "Country Key" },
      { name: "NAME1", len: 35, label: "Customer Name" },
      { name: "ORT01", len: 35, label: "City" },
      { name: "REGIO", len: 3, label: "Region" },
    ],
  },
  {
    name: "VBAK",
    module: "SD / Sales",
    description: "Sales Document: Header Data",
    fields: [
      { name: "VBELN", key: true, len: 10, label: "Sales Document" },
      { name: "ERDAT", inttype: "D", datatype: "DATS", len: 8, label: "Created On" },
      { name: "AUART", len: 4, label: "Sales Doc Type" },
      { name: "VKORG", len: 4, label: "Sales Organization" },
      { name: "KUNNR", len: 10, label: "Sold-To Party" },
      { name: "NETWR", inttype: "P", datatype: "CURR", len: 15, decimals: 2, label: "Net Value" },
      { name: "WAERK", len: 5, label: "SD Document Currency" },
    ],
  },
  {
    name: "VBAP",
    module: "SD / Sales",
    description: "Sales Document: Item Data",
    fields: [
      { name: "VBELN", key: true, len: 10, label: "Sales Document" },
      { name: "POSNR", key: true, inttype: "N", datatype: "NUMC", len: 6, label: "Item Number" },
      { name: "MATNR", len: 18, label: "Material Number" },
      { name: "ARKTX", len: 40, label: "Item Description" },
      { name: "KWMENG", inttype: "P", datatype: "QUAN", len: 15, decimals: 3, label: "Order Quantity" },
      { name: "NETWR", inttype: "P", datatype: "CURR", len: 15, decimals: 2, label: "Net Value" },
    ],
  },
  {
    name: "ACDOCA",
    module: "FI / S/4HANA Finance",
    description: "Universal Journal Entry Line Items",
    fields: [
      { name: "RLDNR", key: true, len: 2, label: "Ledger" },
      { name: "RBUKRS", key: true, len: 4, label: "Company Code" },
      { name: "GJAHR", key: true, inttype: "N", datatype: "NUMC", len: 4, label: "Fiscal Year" },
      { name: "BELNR", key: true, len: 10, label: "Accounting Document" },
      { name: "DOCLN", key: true, len: 6, label: "Line Item" },
      { name: "RACCT", len: 10, label: "G/L Account" },
      { name: "HSL", inttype: "P", datatype: "CURR", len: 15, decimals: 2, label: "Amount in CoCode Crcy" },
      { name: "RHCUR", len: 5, label: "Company Code Currency" },
      { name: "SGTXT", len: 50, label: "Item Text" },
    ],
  },
  {
    name: "SFLIGHT",
    module: "ABAP Training Model",
    description: "SAP Flight Availability & Pricing",
    fields: [
      { name: "CARRID", key: true, len: 3, label: "Airline Code" },
      { name: "CONNID", key: true, inttype: "N", datatype: "NUMC", len: 4, label: "Connection ID" },
      { name: "FLDATE", key: true, inttype: "D", datatype: "DATS", len: 8, label: "Flight Date" },
      { name: "PRICE", inttype: "P", datatype: "CURR", len: 15, decimals: 2, label: "Airfare" },
      { name: "CURRENCY", len: 5, label: "Currency" },
      { name: "SEATSMAX", inttype: "I", datatype: "INT4", len: 10, label: "Max Capacity" },
      { name: "SEATSOCC", inttype: "I", datatype: "INT4", len: 10, label: "Occupied Seats" },
    ],
  },
];

const DDIC_XML_FILES = SAP_DDIC_TABLES.map((tbl) => ({
  filename: `${tbl.name.toLowerCase()}.tabl.xml`,
  contents: buildTableXml(tbl.name, tbl.description, tbl.fields),
}));

const SAP_SEED_STATEMENTS = [
  `DELETE FROM mara;`,
  `DELETE FROM makt;`,
  `DELETE FROM kna1;`,
  `DELETE FROM vbak;`,
  `DELETE FROM vbap;`,
  `DELETE FROM acdoca;`,
  `DELETE FROM sflight;`,
  `INSERT INTO mara (matnr, mtart, matkl, meins, ntgew) VALUES
    ('MAT-1001', 'FERT', 'L001', 'EA', 12.500),
    ('MAT-1002', 'ROH',  'R002', 'KG', 5.250),
    ('MAT-1003', 'HALB', 'S003', 'PC', 3.750),
    ('MAT-1004', 'FERT', 'L001', 'EA', 28.000);`,
  `INSERT INTO makt (matnr, spras, maktx) VALUES
    ('MAT-1001', 'E', 'S/4HANA Industrial Valve'),
    ('MAT-1002', 'E', 'Stainless Steel Alloy'),
    ('MAT-1003', 'E', 'Precision Gear Assembly'),
    ('MAT-1004', 'E', 'Automated Servo Controller');`,
  `INSERT INTO kna1 (kunnr, land1, name1, ort01, regio) VALUES
    ('0000100001', 'IN', 'Apex Engineering Pvt Ltd', 'Bengaluru', 'KA'),
    ('0000100002', 'DE', 'Nordic Automations GmbH', 'Munich', 'BY'),
    ('0000100003', 'US', 'Horizon Manufacturing Inc', 'Austin', 'TX');`,
  `INSERT INTO vbak (vbeln, erdat, auart, vkorg, kunnr, netwr, waerk) VALUES
    ('0000005001', '20261110', 'OR', '1000', '0000100001', 24500.00, 'INR'),
    ('0000005002', '20261115', 'OR', '2000', '0000100002', 14900.00, 'EUR'),
    ('0000005003', '20261122', 'ZOR', '1000', '0000100003', 31200.00, 'USD');`,
  `INSERT INTO vbap (vbeln, posnr, matnr, arktx, kwmeng, netwr) VALUES
    ('0000005001', '000010', 'MAT-1001', 'S/4HANA Industrial Valve', 10.000, 12500.00),
    ('0000005001', '000020', 'MAT-1004', 'Automated Servo Controller', 4.000, 12000.00),
    ('0000005002', '000010', 'MAT-1003', 'Precision Gear Assembly', 25.000, 14900.00),
    ('0000005003', '000010', 'MAT-1004', 'Automated Servo Controller', 12.000, 31200.00);`,
  `INSERT INTO acdoca (rldnr, rbukrs, gjahr, belnr, docln, racct, hsl, rhcur, sgtxt) VALUES
    ('0L', '1000', '2026', '1900000001', '000001', '0000400000', 45000.00, 'USD', 'Product Sales Revenue Q4'),
    ('0L', '1000', '2026', '1900000002', '000001', '0000500000', -14250.50, 'USD', 'Raw Material Consumption'),
    ('0L', '1000', '2026', '1900000003', '000001', '0000610000', -6800.00, 'USD', 'Logistics & Freight Settlement'),
    ('0L', '2000', '2026', '1900000004', '000001', '0000400000', 18900.00, 'EUR', 'EU Export Revenue');`,
  `INSERT INTO sflight (carrid, connid, fldate, price, currency, seatsmax, seatsocc) VALUES
    ('LH', '0400', '20261215', 899.00, 'EUR', 320, 285),
    ('SQ', '0025', '20261220', 1150.00, 'USD', 290, 240),
    ('AI', '0101', '20261228', 745.00, 'USD', 250, 198);`,
];

export const SAP_ABAP_TEMPLATES = [
  {
    name: "S/4HANA Modern ABAP 7.40+",
    stdin: "",
    code: `REPORT z_s4hana_modern_abap.
* Modern ABAP 7.40+ Syntax: Inline Declarations, String Templates & VALUE #()

DATA(lv_release) = 'SAP S/4HANA 2023 FPS02'.
DATA(lv_topic)   = 'ABAP Cloud & Clean Core'.

WRITE: / |System: { lv_release } |, |Module: { lv_topic }|.

TYPES: BEGIN OF ty_module,
         code  TYPE string,
         title TYPE string,
         hours TYPE i,
       END OF ty_module.

DATA lt_curriculum TYPE STANDARD TABLE OF ty_module WITH EMPTY KEY.
lt_curriculum = VALUE #(
  ( code = 'S4D400' title = 'ABAP Programming Foundations' hours = 35 )
  ( code = 'S4D430' title = 'Data Modeling with ABAP CDS' hours = 40 )
  ( code = 'S4D437' title = 'Transactional Apps with RAP' hours = 45 )
).

DATA(lv_total_hrs) = 0.
LOOP AT lt_curriculum INTO DATA(ls_mod).
  lv_total_hrs = lv_total_hrs + ls_mod-hours.
  WRITE: / |[{ ls_mod-code }] { ls_mod-title } -> { ls_mod-hours } hrs|.
ENDLOOP.
WRITE: / |Total Training Hours: { lv_total_hrs }|.
`,
  },
  {
    name: "S/4HANA Material Master (MARA + MAKT)",
    stdin: "",
    code: `REPORT z_s4_material_master.
* OpenSQL INNER JOIN across S/4HANA Material Master tables MARA & MAKT

TYPES: BEGIN OF ty_material,
         matnr TYPE mara-matnr,
         mtart TYPE mara-mtart,
         meins TYPE mara-meins,
         ntgew TYPE mara-ntgew,
         maktx TYPE makt-maktx,
       END OF ty_material.

DATA lt_materials TYPE STANDARD TABLE OF ty_material WITH EMPTY KEY.

SELECT m~matnr, m~mtart, m~meins, m~ntgew, t~maktx
  FROM mara AS m
  INNER JOIN makt AS t
    ON t~matnr = m~matnr
   AND t~spras = 'E'
  ORDER BY m~matnr
  INTO TABLE @lt_materials.

IF sy-subrc = 0.
  WRITE: / |Material Master Records Found: { lines( lt_materials ) }|.
  LOOP AT lt_materials INTO DATA(ls_mat).
    WRITE: / ls_mat-matnr, ls_mat-mtart, ls_mat-meins, ls_mat-maktx.
  ENDLOOP.
ELSE.
  WRITE: / 'No materials found in MARA.'.
ENDIF.
`,
  },
  {
    name: "Universal Journal Finance (ACDOCA)",
    stdin: "",
    code: `REPORT z_s4_universal_journal.
* Query SAP S/4HANA Flagship Universal Journal Table (ACDOCA)

DATA lt_acdoca TYPE STANDARD TABLE OF acdoca WITH EMPTY KEY.

SELECT *
  FROM acdoca
  WHERE rbukrs = '1000'
  ORDER BY belnr
  INTO TABLE @lt_acdoca.

DATA lv_net_balance TYPE p DECIMALS 2.
WRITE: / '--- S/4HANA Universal Journal (Company Code 1000) ---'.

LOOP AT lt_acdoca INTO DATA(ls_doc).
  lv_net_balance = lv_net_balance + ls_doc-hsl.
  WRITE: / ls_doc-belnr, ls_doc-racct, ls_doc-hsl, ls_doc-rhcur, ls_doc-sgtxt.
ENDLOOP.

WRITE: / |Net Operating Balance (CoCode 1000): { lv_net_balance } USD|.
`,
  },
  {
    name: "Sales Order Join (KNA1 + VBAK + VBAP)",
    stdin: "",
    code: `REPORT z_s4_sales_orders.
* Query S/4HANA SD Sales Header (VBAK), Items (VBAP) & Customer (KNA1)

TYPES: BEGIN OF ty_order_line,
         vbeln TYPE vbak-vbeln,
         name1 TYPE kna1-name1,
         posnr TYPE vbap-posnr,
         matnr TYPE vbap-matnr,
         arktx TYPE vbap-arktx,
         netwr TYPE vbap-netwr,
         waerk TYPE vbak-waerk,
       END OF ty_order_line.

DATA lt_orders TYPE STANDARD TABLE OF ty_order_line WITH EMPTY KEY.

SELECT h~vbeln, c~name1, i~posnr, i~matnr, i~arktx, i~netwr, h~waerk
  FROM vbak AS h
  INNER JOIN kna1 AS c ON c~kunnr = h~kunnr
  INNER JOIN vbap AS i ON i~vbeln = h~vbeln
  ORDER BY h~vbeln, i~posnr
  INTO TABLE @lt_orders.

LOOP AT lt_orders INTO DATA(ls_ord).
  WRITE: / ls_ord-vbeln, ls_ord-posnr, |Customer: { ls_ord-name1 }|, |Item: { ls_ord-arktx }|, ls_ord-netwr, ls_ord-waerk.
ENDLOOP.
`,
  },
  {
    name: "OO ABAP Class & SFLIGHT CRUD",
    stdin: "",
    code: `REPORT z_s4_oo_flight_report.
* Object-Oriented ABAP Class querying SFLIGHT training table

CLASS lcl_flight_service DEFINITION.
  PUBLIC SECTION.
    METHODS display_available_flights.
ENDCLASS.

CLASS lcl_flight_service IMPLEMENTATION.
  METHOD display_available_flights.
    DATA lt_flights TYPE STANDARD TABLE OF sflight WITH EMPTY KEY.
    SELECT * FROM sflight ORDER BY fldate INTO TABLE @lt_flights.

    WRITE: / |Loaded { lines( lt_flights ) } flights from SAP SFLIGHT:|.
    LOOP AT lt_flights INTO DATA(ls_fl).
      DATA(lv_open) = ls_fl-seatsmax - ls_fl-seatsocc.
      WRITE: / ls_fl-carrid, ls_fl-connid, ls_fl-fldate, ls_fl-price, ls_fl-currency, |Available Seats: { lv_open }|.
    ENDLOOP.
  ENDMETHOD.
ENDCLASS.

START-OF-SELECTION.
  DATA(lo_service) = NEW lcl_flight_service( ).
  lo_service->display_available_flights( ).
`,
  },
];

async function ensureAbapModulesLoaded() {
  if (!cachedRuntimeMod) {
    cachedRuntimeMod = await import("@abaplint/runtime");
  }
  if (!cachedTranspilerMod) {
    cachedTranspilerMod = await import("@abaplint/transpiler");
  }
  if (!cachedSqliteDbClass) {
    const dbMod = await import("@abaplint/database-sqlite");
    cachedSqliteDbClass = dbMod.SQLiteDatabaseClient || dbMod.default?.SQLiteDatabaseClient;
  }
}

function getAbapRuntimeApi() {
  return {
    ABAP: cachedRuntimeMod?.ABAP || cachedRuntimeMod?.default?.ABAP,
    MemoryConsole: cachedRuntimeMod?.MemoryConsole || cachedRuntimeMod?.default?.MemoryConsole,
  };
}

function getTranspilerApi() {
  return {
    Transpiler: cachedTranspilerMod?.Transpiler || cachedTranspilerMod?.default?.Transpiler,
    UnknownTypesEnum: cachedTranspilerMod?.UnknownTypesEnum || cachedTranspilerMod?.default?.UnknownTypesEnum,
  };
}

function stripEsmModuleWrapper(jsCode) {
  return String(jsCode || "")
    .replace(/^\s*import\s+[\s\S]*?from\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/^\s*import\s+["'][^"']+["'];?\s*$/gm, "")
    .replace(/\bexport\s*\{[^}]*\};?/g, "");
}

async function ensureAbapDatabase(abapInstance, schemas = []) {
  if (!cachedSqlite) {
    if (!cachedSqlitePromise) {
      cachedSqlitePromise = (async () => {
        const client = new cachedSqliteDbClass({
          sqlJs: {
            locateFile: (file) => `/compilers/sql/${file}?v=1.17.0`,
          },
        });
        await client.connect();
        abapInstance.context.databaseConnections["DEFAULT"] = client;
        try {
          if (schemas.length > 0) {
            await client.execute(schemas);
          }
          await client.execute(SAP_SEED_STATEMENTS);
        } catch (dbErr) {
          try {
            await client.disconnect();
          } catch {}
          throw dbErr;
        }
        cachedSqlite = client;
        return client;
      })().finally(() => {
        cachedSqlitePromise = null;
      });
    }
    await cachedSqlitePromise;
  }
  abapInstance.context.databaseConnections["DEFAULT"] = cachedSqlite;
  if (abapInstance.builtin?.sy?.get) {
    abapInstance.builtin.sy.get().dbsys?.set(cachedSqlite.name);
  }
  return cachedSqlite;
}

export async function resetAbapDatabase() {
  cachedSqlitePromise = null;
  if (cachedSqlite) {
    try {
      await cachedSqlite.disconnect();
    } catch {
      // ignore disconnect error on reset
    }
    cachedSqlite = null;
  }
  await ensureAbapModulesLoaded();
  const { ABAP, MemoryConsole } = getAbapRuntimeApi();
  const { Transpiler, UnknownTypesEnum } = getTranspilerApi();
  const abap = new ABAP({ console: new MemoryConsole() });
  globalThis.abap = abap;
  const transpiler = new Transpiler({ unknownTypes: UnknownTypesEnum.runtimeError, ignoreSourceMap: true });
  const compiled = await transpiler.runRaw([...DDIC_XML_FILES]);
  await ensureAbapDatabase(abap, compiled.databaseSetup?.schemas?.sqlite || []);
  return await getAbapSchemaSnapshot();
}

export async function getAbapSchemaSnapshot() {
  await ensureAbapModulesLoaded();
  const { ABAP, MemoryConsole } = getAbapRuntimeApi();
  const { Transpiler, UnknownTypesEnum } = getTranspilerApi();

  if (!cachedSqlite) {
    const abap = new ABAP({ console: new MemoryConsole() });
    globalThis.abap = abap;
    const transpiler = new Transpiler({ unknownTypes: UnknownTypesEnum.runtimeError, ignoreSourceMap: true });
    const compiled = await transpiler.runRaw([...DDIC_XML_FILES]);
    await ensureAbapDatabase(abap, compiled.databaseSetup?.schemas?.sqlite || []);
  }

  const sqliteRaw = cachedSqlite?.sqlite;
  return SAP_DDIC_TABLES.map((tbl) => {
    let rowCount = 0;
    if (sqliteRaw) {
      try {
        const res = sqliteRaw.exec(`SELECT COUNT(*) FROM ${tbl.name.toLowerCase()}`);
        rowCount = Number(res?.[0]?.values?.[0]?.[0] || 0);
      } catch {
        rowCount = 0;
      }
    }
    return {
      table: tbl.name,
      module: tbl.module,
      description: tbl.description,
      rowCount,
      columns: tbl.fields.map((f) => ({ name: f.name, type: f.datatype || "CHAR", key: Boolean(f.key) })),
    };
  });
}

export async function previewAbapTable(tableName) {
  await getAbapSchemaSnapshot();
  const sqliteRaw = cachedSqlite?.sqlite;
  if (!sqliteRaw) return null;
  const safeName = String(tableName || "").replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
  if (!safeName) return null;
  try {
    const res = sqliteRaw.exec(`SELECT * FROM ${safeName} LIMIT 25`);
    if (res && res.length > 0) {
      return { columns: res[0].columns, values: res[0].values };
    }
    return { columns: [], values: [] };
  } catch {
    return null;
  }
}

export async function runAbapBrowser(source, { onStatus } = {}) {
  const started = performance.now();
  try {
    if (onStatus) onStatus("Loading SAP ABAP S/4HANA runtime...");
    await ensureAbapModulesLoaded();

    const { ABAP, MemoryConsole } = getAbapRuntimeApi();
    const { Transpiler, UnknownTypesEnum } = getTranspilerApi();

    if (!ABAP || !Transpiler || !cachedSqliteDbClass) {
      throw new Error("ABAP transpiler or runtime failed to initialize.");
    }

    if (onStatus) onStatus("Checking ABAP syntax & transpiling...");
    const abap = new ABAP({ console: new MemoryConsole() });
    globalThis.abap = abap;

    const transpiler = new Transpiler({
      unknownTypes: UnknownTypesEnum.runtimeError,
      ignoreSourceMap: true,
    });

    const compiled = await transpiler.runRaw([
      ...DDIC_XML_FILES,
      {
        filename: "zlearnforge_lab.prog.abap",
        contents: String(source || ""),
      },
    ]);

    if (onStatus) onStatus("Connecting S/4HANA SQLite tables...");
    await ensureAbapDatabase(abap, compiled.databaseSetup?.schemas?.sqlite || []);

    const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;

    // Register DDIC structures & types in abap.DDIC
    for (const obj of compiled.objects) {
      if (obj.object.type !== "PROG") {
        const js = stripEsmModuleWrapper(obj.chunk.getCode());
        if (js.trim()) {
          new Function(js)();
        }
      }
    }

    const progObj = compiled.objects.find((o) => o.object.type === "PROG");
    if (!progObj) {
      throw new Error("No executable ABAP REPORT / program block was produced.");
    }

    if (onStatus) onStatus("Executing ABAP program...");
    const progJs = stripEsmModuleWrapper(progObj.chunk.getCode());
    const runner = new AsyncFunction(`${progJs}\nif (typeof $main === "function") { await $main(); }`);
    await runner();

    const stdout = abap.console.get() || "";
    const sySubrc = abap.builtin?.sy?.get()?.subrc?.get?.();
    const schema = await getAbapSchemaSnapshot();

    return {
      ok: true,
      stdout: stdout || "(Program executed cleanly with no WRITE output.)",
      stderr: "",
      sySubrc: typeof sySubrc === "number" ? sySubrc : 0,
      schema,
      runMs: Math.round(performance.now() - started),
      engine: "SAP ABAP S/4HANA Lab (abaplint + SQLite WASM)",
    };
  } catch (err) {
    const rawMsg = err?.message || String(err);
    const cleanedMsg = rawMsg.replace(/zlearnforge_lab\.prog\.abap:/g, "Line ");
    return {
      ok: false,
      stdout: "",
      stderr: cleanedMsg,
      runMs: Math.round(performance.now() - started),
      engine: "SAP ABAP S/4HANA Lab (abaplint + SQLite WASM)",
    };
  }
}
