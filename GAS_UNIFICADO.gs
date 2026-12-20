/**
 * GOOGLE APPS SCRIPT - BACKEND UNIFICADO PARA APP ECONOMÍA
 *
 * Incluye todas las funciones necesarias en un solo archivo:
 *  1. Datos iniciales (Auxiliar y Referencias)
 *  2. Guardar registro de pago + comisiones + correo (Base y Mensaje)
 *  3. Consulta por fecha (Base, omitiendo anulados)
 *  4. Consulta por miembro - últimos 12 meses (Base, omitiendo anulados)
 *
 * Instrucciones de despliegue:
 *  1. Deje únicamente este archivo (.gs) en el editor de Apps Script.
 *  2. Guarde los cambios (Ctrl + S).
 *  3. Vaya a Implementar -> Nueva implementación -> Aplicación web.
 *     - Ejecutar como: Yo
 *     - Quién tiene acceso: Cualquier persona
 *  4. Copie la URL /exec generada para configurarla en src/services/api.js.
 */

const TOKEN_SEGURIDAD = "MiClaveSecreta1234";

function doGet(e) {
  if (!e || !e.parameter || e.parameter.token !== TOKEN_SEGURIDAD) {
    return createJsonResponse({ error: "No autorizado" });
  }

  try {
    if (e.parameter.fecha !== undefined) {
      return createJsonResponse(consultarPorFecha(e.parameter.fecha));
    }

    if (e.parameter.miembro !== undefined) {
      return createJsonResponse(consultarPorMiembro(e.parameter.miembro));
    }

    return createJsonResponse(obtenerDatosIniciales());
  } catch (err) {
    return createJsonResponse({ error: err.toString() });
  }
}

function doPost(e) {
  let postData;
  try {
    postData = JSON.parse(e.postData.contents);
  } catch (err) {
    return createJsonResponse({ error: "Invalid JSON" });
  }

  if (postData.token !== TOKEN_SEGURIDAD) {
    return createJsonResponse({ error: "No autorizado" });
  }

  try {
    if (postData.action === "editar") {
      return createJsonResponse(Editar(postData.data));
    }
    const result = Guardar(postData.data);
    return createJsonResponse({ message: result });
  } catch (err) {
    return createJsonResponse({ error: err.toString() });
  }
}

function createJsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * 1. Obtiene los datos iniciales desde Auxiliar y Referencias
 */
function obtenerDatosIniciales() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();

  let responsables = [];
  let conceptos = [];
  let categoriasLista = [];
  let miembrosData = [];

  const hojaAux = ss.getSheetByName("Auxiliar");
  if (hojaAux) {
    const lrAux = hojaAux.getLastRow();
    responsables = hojaAux.getRange("E2:E20").getValues().flat().filter(String);

    if (lrAux >= 2) {
      conceptos = hojaAux.getRange("A2:C" + lrAux).getValues()
        .map(f => ({ concepto: f[0], esCuota: f[1], codigoAux: f[2] }))
        .filter(item => item.concepto !== "");

      categoriasLista = hojaAux.getRange("A2:A" + lrAux).getValues().flat().filter(String);
    }
  }

  const hojaRef = ss.getSheetByName("Referencias");
  if (hojaRef) {
    const lrRef = hojaRef.getLastRow();
    if (lrRef >= 2) {
      const datosRef = hojaRef.getRange(2, 2, lrRef - 1, 19).getValues();
      miembrosData = datosRef.map(fila => ({
        nombre: fila[0],
        correo: fila[2],
        categoria: fila[5],
        codigoRef: fila[6],
        cuota: fila[13],
        saldoPendiente: fila[17],
        cuotasPendientes: fila[18]
      })).filter(item => item.nombre !== "");
    }
  }

  return {
    responsables: responsables,
    conceptos: conceptos,
    categoriasLista: categoriasLista,
    miembros: miembrosData
  };
}

/**
 * 2. Consulta registros de la hoja Base filtrados por fecha (YYYY-MM-DD)
 */
function consultarPorFecha(fechaParam) {
  if (!fechaParam || fechaParam.trim() === "") {
    return { error: "El parámetro 'fecha' es requerido." };
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Base");
  if (!sheet) {
    return { error: "La hoja 'Base' no fue encontrada." };
  }

  const tz = Session.getScriptTimeZone();
  const data = sheet.getDataRange().getValues();
  const headers = data[0] || [];
  const anuladoIndex = headers.indexOf("Anulado") !== -1 ? headers.indexOf("Anulado") : 18;
  const fechaBuscada = fechaParam.trim();
  const result = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];

    // Omitir filas marcadas como anuladas
    const anuladoVal = row[anuladoIndex];
    if (String(anuladoVal || "").trim().toUpperCase() === "SI") {
      continue;
    }

    const fechaCelda = row[0]; // Columna A (Fecha)
    if (!fechaCelda) continue;

    let fechaFormateada = "";
    if (fechaCelda instanceof Date) {
      fechaFormateada = Utilities.formatDate(fechaCelda, tz, "yyyy-MM-dd");
    } else {
      fechaFormateada = fechaCelda.toString().split("T")[0].split(" ")[0].trim();
    }

    if (fechaFormateada === fechaBuscada) {
      let fechaRegistroStr = "";
      if (row[16] instanceof Date) {
        fechaRegistroStr = Utilities.formatDate(row[16], tz, "yyyy-MM-dd HH:mm:ss");
      } else if (row[16] !== undefined && row[16] !== null) {
        fechaRegistroStr = String(row[16]).trim();
      }

      result.push({
        "fila": i + 1,
        "Fecha": fechaFormateada,
        "Responsable": row[1] || "",
        "Miembro": row[2] || "",
        "Concepto": row[3] || "",
        "Es_Cuota": row[4] || "",
        "Medio_Pago": row[5] || "",
        "Valor": row[6] !== undefined && row[6] !== "" ? row[6] : 0,
        "Saldo": row[13] !== undefined && row[13] !== "" ? row[13] : 0,
        "Observaciones": row[14] || "",
        "Codigo": row[15] || "",
        "Fecha_Registro": fechaRegistroStr
      });
    }
  }

  return result;
}

/**
 * 3. Consulta registros de la hoja Base por miembro (últimos 12 meses)
 */
function consultarPorMiembro(miembroParam) {
  if (!miembroParam || miembroParam.trim() === "") {
    return { error: "El parámetro 'miembro' es requerido." };
  }

  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Base");
  if (!sheet) {
    return { error: "La hoja 'Base' no fue encontrada." };
  }

  const tz = Session.getScriptTimeZone();
  const miembroBuscado = miembroParam.toLowerCase().trim();
  const data = sheet.getDataRange().getValues();
  const headers = data[0] || [];
  const anuladoIndex = headers.indexOf("Anulado") !== -1 ? headers.indexOf("Anulado") : 18;
  const result = [];

  const hoy = new Date();
  const limiteFecha = new Date();
  limiteFecha.setMonth(hoy.getMonth() - 12);
  limiteFecha.setHours(0, 0, 0, 0);

  for (let i = 1; i < data.length; i++) {
    const row = data[i];

    // Omitir filas marcadas como anuladas
    const anuladoVal = row[anuladoIndex];
    if (String(anuladoVal || "").trim().toUpperCase() === "SI") {
      continue;
    }

    const miembroCelda = row[2] ? row[2].toString().toLowerCase().trim() : "";
    if (miembroCelda === miembroBuscado) {
      const fechaCelda = row[0]; // Columna A
      if (!fechaCelda) continue;

      let fechaObjeto;
      if (fechaCelda instanceof Date) {
        fechaObjeto = fechaCelda;
      } else {
        const fechaTexto = String(fechaCelda).trim();
        fechaObjeto = /^\d{4}-\d{2}-\d{2}$/.test(fechaTexto)
          ? new Date(fechaTexto + "T12:00:00")
          : new Date(fechaCelda);
      }

      if (!isNaN(fechaObjeto.getTime()) && fechaObjeto >= limiteFecha) {
        result.push({
          "Fecha": Utilities.formatDate(fechaObjeto, tz, "yyyy-MM-dd"),
          "Miembro": row[2],  // Columna C
          "Concepto": row[3], // Columna D
          "Valor": row[6]     // Columna G
        });
      }
    }
  }

  return result;
}

/**
 * 4. Estructura de pago con comisiones y guardado en Base
 */
class newData {
  constructor(fecha, responsable, miembro, correo, concepto, esCuota, valor, formaDePago, saldo, comentario, codigo, idFirebase) {
    this.fecha = fecha;
    this.responsable = responsable;
    this.miembro = miembro;
    this.correo = correo;
    this.concepto = concepto;
    this.esCuota = esCuota ? esCuota.toLowerCase() : "";
    this.formaDePago = formaDePago;
    this.valor = parseFloat(valor) || 0;
    this.saldo = saldo;
    this.comentario = comentario;
    this.codigo = codigo;
    this.idFirebase = idFirebase || "";

    const com_Tarjeta = 0.9865;
    const com_Pagala = 0.9723;
    const com_PayWay = 0.9864;

    this.efectivo = (formaDePago === "Efectivo") ? this.valor : 0;
    this.transferencia = (formaDePago === "Transferencia") ? this.valor : 0;
    this.tarjeta = (formaDePago === "Tarjeta") ? this.valor * com_Tarjeta : 0;
    this.pagala = (formaDePago === "Pagala") ? this.valor * com_Pagala : 0;
    this.payway = (formaDePago === "PayWay") ? this.valor * com_PayWay : 0;

    this.total = this.efectivo + this.transferencia + this.tarjeta + this.pagala + this.payway;
  }
}

function Guardar(objetoData) {
  try {
    if (!objetoData.responsable || objetoData.responsable.trim() === "") {
      return "Error: Debe seleccionar un responsable.";
    }

    const datos = new newData(
      objetoData.fecha, objetoData.responsable, objetoData.miembro,
      objetoData.correo, objetoData.concepto, objetoData.esCuota,
      objetoData.valor, objetoData.formaDePago, objetoData.saldo,
      objetoData.observaciones, objetoData.codigo, objetoData.idFirebase
    );

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hojaBase = ss.getSheetByName("Base");
    if (!hojaBase) return "Error: No existe la hoja 'Base'.";

    const fechaRegistro = objetoData.fechaRegistro || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd hh:mm:ss");

    hojaBase.appendRow([
      datos.fecha, datos.responsable, datos.miembro, datos.concepto,
      datos.esCuota, datos.formaDePago, datos.valor,
      datos.efectivo, datos.tarjeta, datos.transferencia, datos.pagala, datos.payway,
      datos.total, datos.saldo, datos.comentario, datos.codigo,
      fechaRegistro,
      datos.idFirebase
    ]);

    // Forzar a Google Sheets a mostrar fecha y hora en la columna 17 (Q)
    hojaBase.getRange(hojaBase.getLastRow(), 17).setNumberFormat("yyyy-mm-dd hh:mm:ss");

    if ((objetoData.enviarCorreo === true || objetoData.enviarCorreo === "true") && datos.correo && datos.correo.trim() !== "") {
      const hojaMsg = ss.getSheetByName("Mensaje");
      if (!hojaMsg) return "Guardado en Base, pero no se encontró la hoja 'Mensaje'.";

      const nombreCorto = extraerPrimerNombre(datos.miembro);
      let cuerpo = (datos.esCuota === "si") ? hojaMsg.getRange("A2").getValue() : hojaMsg.getRange("A1").getValue();

      cuerpo = cuerpo.replace("{name}", nombreCorto)
        .replace("{cantidad}", datos.valor)
        .replace("{concepto}", datos.concepto)
        .replace("{saldo}", (datos.saldo - datos.valor));

      MailApp.sendEmail({
        name: "Secretaria de Economía",
        to: datos.correo,
        replyTo: "economiast@acropolis.org.sv",
        subject: "Aviso de Pago",
        body: cuerpo
      });
      return "Registro guardado y correo enviado a " + nombreCorto;
    }

    return "Registro guardado (Sin correo enviado).";
  } catch (e) {
    return "Error: " + e.toString();
  }
}

function extraerPrimerNombre(nombreCompleto) {
  if (!nombreCompleto) return "";
  const partes = nombreCompleto.trim().split(/\s+/);
  return partes[0];
}

/**
 * 5. Edita una fila existente en la hoja Base (columnas A..P),
 *    recalculando comisiones y total, sin enviar correo y sin dejar rastro.
 */
function Editar(objetoData) {
  try {
    if (!objetoData) {
      return { ok: false, error: "Datos de edición inválidos." };
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hojaBase = ss.getSheetByName("Base");
    if (!hojaBase) {
      return { ok: false, error: "No existe la hoja 'Base'." };
    }

    const fila = parseInt(objetoData.fila, 10);
    const lastRow = hojaBase.getLastRow();
    if (isNaN(fila) || fila < 2 || fila > lastRow) {
      return { ok: false, error: "Fila inválida." };
    }

    if (!objetoData.responsable || String(objetoData.responsable).trim() === "") {
      return { ok: false, error: "Debe seleccionar un responsable." };
    }
    if (!objetoData.miembro || String(objetoData.miembro).trim() === "") {
      return { ok: false, error: "Debe indicar un miembro." };
    }

    const tz = Session.getScriptTimeZone();
    const filaActual = hojaBase.getRange(fila, 1, 1, 18).getValues()[0];

    // Verificación de seguridad para no sobrescribir otra fila
    const original = objetoData.original || {};
    let fechaActual = "";
    if (filaActual[0] instanceof Date) {
      fechaActual = Utilities.formatDate(filaActual[0], tz, "yyyy-MM-dd");
    } else if (filaActual[0] !== undefined && filaActual[0] !== null) {
      fechaActual = String(filaActual[0]).split("T")[0].split(" ")[0].trim();
    }

    const miembroActual = filaActual[2] !== undefined && filaActual[2] !== null
      ? String(filaActual[2]).trim()
      : "";

    let fechaRegistroActual = "";
    if (filaActual[16] instanceof Date) {
      fechaRegistroActual = Utilities.formatDate(filaActual[16], tz, "yyyy-MM-dd HH:mm:ss");
    } else if (filaActual[16] !== undefined && filaActual[16] !== null) {
      fechaRegistroActual = String(filaActual[16]).trim();
    }

    const origFecha = original.fecha ? String(original.fecha).split("T")[0].split(" ")[0].trim() : "";
    const origMiembro = original.miembro ? String(original.miembro).trim() : "";
    const origFechaReg = original.fechaRegistro ? String(original.fechaRegistro).trim() : "";

    if (
      (origFecha && origFecha !== fechaActual) ||
      (origMiembro && origMiembro !== miembroActual) ||
      (origFechaReg && origFechaReg !== fechaRegistroActual)
    ) {
      return { ok: false, error: "El registro cambió de posición en la hoja. Vuelve a buscar antes de editar." };
    }

    const saldoRaw = objetoData.saldo;
    const saldoVal = (saldoRaw === "" || saldoRaw === undefined || saldoRaw === null)
      ? 0
      : (isNaN(parseFloat(saldoRaw)) ? 0 : parseFloat(saldoRaw));

    const datos = new newData(
      objetoData.fecha,
      objetoData.responsable,
      objetoData.miembro,
      "",
      objetoData.concepto,
      objetoData.esCuota,
      objetoData.valor,
      objetoData.formaDePago,
      saldoVal,
      objetoData.observaciones,
      objetoData.codigo,
      ""
    );

    // Sobrescribir únicamente columnas A..P (1..16), preservando Q (Fecha Registro), R (idFirebase) y S (Anulado)
    hojaBase.getRange(fila, 1, 1, 16).setValues([[
      datos.fecha,
      datos.responsable,
      datos.miembro,
      datos.concepto,
      datos.esCuota,
      datos.formaDePago,
      datos.valor,
      datos.efectivo,
      datos.tarjeta,
      datos.transferencia,
      datos.pagala,
      datos.payway,
      datos.total,
      datos.saldo,
      datos.comentario,
      datos.codigo
    ]]);

    return { ok: true, message: "Registro actualizado correctamente." };
  } catch (e) {
    return { ok: false, error: e.toString() };
  }
}
