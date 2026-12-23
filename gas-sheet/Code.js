function onOpen() {
  const hi = SpreadsheetApp.getUi();
  hi.createMenu('Economia')
    .addItem('Ingreso de Datos', 'mostrarFormulario')
    .addItem('Consultar Historial Miembro', 'mostrarHistorial') // <-- NUEVO BOTÓN
    .addItem('Consulta/Editar/Eliminar Registro', 'mostrarConsultaFecha') // <-- NUEVO BOTÓN
    .addSeparator() // Una línea divisoria para organizar
    .addItem('Saldos por Grupo', 'mostrarDatosGrupos') // <-- EL NUEVO BOTÓN
    .addItem('Reporte Economia', 'mostrarDashboard') // <-- NUEVO BOTÓN PARA EL DASHBOARD
    .addItem('Exportar Data', 'mostrarFormularioExportacion')
    .addToUi();

  var ui = SpreadsheetApp.getUi();
 // Or DocumentApp or FormApp.
 ui.createMenu('No Entrar')
     .addItem('RunEmails', 'sendEmails')
     .addItem('Ordenar', 'autoSort')
     .addToUi();



  
}

function mostrarFormulario() {
  const html = HtmlService.createHtmlOutputFromFile('Formulario')
    .setWidth(600) 
    .setHeight(850)
    .setTitle('Entrada de Datos');
  SpreadsheetApp.getUi().showModalDialog(html, 'Registro de Información');
}

// Nota: obtenerDatosIniciales(), Guardar(), Editar() y extraerPrimerNombre()
// viven ahora en GAS_UNIFICADO.js como única fuente de verdad (13 columnas A..M).

// ==========================================
// FUNCIONES PARA EL MÓDULO DE HISTORIAL
// ==========================================

function mostrarHistorial() {
  const html = HtmlService.createHtmlOutputFromFile('HistorialMiembro')
    .setWidth(750) 
    .setHeight(600)
    .setTitle('Consulta de Historial por Miembro');
  SpreadsheetApp.getUi().showModalDialog(html, 'Historial de Movimientos');
}

function obtenerListaMiembrosHistorial() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hojaRef = ss.getSheetByName("Referencias");
  if (!hojaRef) return [];
  
  const lr = hojaRef.getLastRow();
  if (lr < 2) return [];
  
  // Columna B es el índice 2 (Fila 2, Columna 2)
  const nombres = hojaRef.getRange(2, 2, lr - 1, 1).getValues().flat().filter(String);
  return nombres;
}

function obtenerDatosHistorial(miembroSeleccionado) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hojaBase = ss.getSheetByName("Base");
  
  if (!hojaBase) return { error: "No se encontró la hoja 'Base'." };
  
  const lr = hojaBase.getLastRow();
  if (lr < 2) return { datos: [] }; // No hay datos
  
  // Traemos las columnas A hasta M (13 columnas en total) para llegar a "Anulado"
  // Índices: A=0(Fecha), C=2(Miembro), D=3(Concepto), G=6(Valor), M=12(Anulado)
  const data = hojaBase.getRange(2, 1, lr - 1, 13).getValues();
  
  // Calculamos la fecha de hace exactamente 12 meses
  const fechaLimite = new Date();
  fechaLimite.setMonth(fechaLimite.getMonth() - 12);
  
  const resultados = [];
  
  for (let i = 0; i < data.length; i++) {
    const fila = data[i];
    const fechaFila = new Date(fila[0]);
    const miembroFila = String(fila[2] || "").trim();
    
    // Capturamos la columna M (Anulado) y la pasamos a mayúsculas para evitar errores ("Si", "si", "SI")
    const estadoAnulado = String(fila[12] || "").trim().toUpperCase();
    
    // Filtramos por miembro seleccionado, fecha válida, y que NO esté marcado como "SI" en Anulado
    if (miembroFila === miembroSeleccionado && fechaFila >= fechaLimite && estadoAnulado !== "SI") {
      
      // Formateamos la fecha para que se vea bonita en el HTML (DD/MM/YYYY)
      let fechaFormateada = "";
      if (!isNaN(fechaFila.getTime())) {
        fechaFormateada = Utilities.formatDate(fechaFila, Session.getScriptTimeZone(), "dd/MM/yyyy");
      }
      
      resultados.push({
        fecha: fechaFormateada,
        miembro: miembroFila,
        concepto: fila[3],
        valor: fila[6]
      });
    }
  }
  
  // Invertimos el arreglo para que los pagos más recientes salgan arriba
  resultados.reverse(); 
  
  return { datos: resultados };
}

// ==========================================
// FUNCIONES PARA CONSULTA Y BORRADO POR FECHA
// ==========================================
function mostrarConsultaFecha() {
  const html = HtmlService.createHtmlOutputFromFile('ConsultaFecha')
    .setWidth(900)
    .setHeight(660)
    .setTitle('Consulta, Edición y Anulación de Registros');
  SpreadsheetApp.getUi().showModalDialog(html, 'Registros por Fecha');
}


function obtenerDatosPorFecha(fechaBuscada) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hojaBase = ss.getSheetByName("Base");
  
  if (!hojaBase) return { error: "No se encontró la hoja 'Base'." };
  
  const lr = hojaBase.getLastRow();
  if (lr < 2) return { datos: [] }; 
  
  const tz = Session.getScriptTimeZone();
  // Lectura de las 13 columnas actuales (A..M)
  const data = hojaBase.getRange(1, 1, lr, 13).getValues();
  const resultados = [];
  
  for (let i = 1; i < data.length; i++) {
    const fila = data[i];
    
    // 1. Filtrar registros anulados (Columna M = índice 12)
    const estadoAnulado = String(fila[12] || "").trim().toUpperCase();
    if (estadoAnulado === "SI") continue;
    
    // 2. Fecha de Registro en Columna L (índice 11)
    const fechaFila = fila[11]; 
    
    if (!fechaFila) continue;
    
    let fechaStr = "";
    let fechaRegistroExacta = "";
    if (fechaFila instanceof Date) {
      fechaStr = Utilities.formatDate(fechaFila, tz, "yyyy-MM-dd");
      fechaRegistroExacta = Utilities.formatDate(fechaFila, tz, "yyyy-MM-dd HH:mm:ss");
    } else {
      fechaRegistroExacta = String(fechaFila).trim();
      const partes = fechaRegistroExacta.split("/");
      if (partes.length === 3) {
        fechaStr = `${partes[2].substring(0, 4)}-${partes[1].padStart(2, '0')}-${partes[0].padStart(2, '0')}`;
      } else {
        fechaStr = fechaRegistroExacta.substring(0, 10);
      }
    }
    
    if (fechaStr === fechaBuscada) {
      let fechaPagoAMostrar = "";
      let fechaISO = "";
      if (fila[0] instanceof Date) {
        fechaPagoAMostrar = Utilities.formatDate(fila[0], tz, "dd/MM/yyyy");
        fechaISO = Utilities.formatDate(fila[0], tz, "yyyy-MM-dd");
      } else if (fila[0] !== undefined && fila[0] !== null) {
        const raw = String(fila[0]).split("T")[0].split(" ")[0].trim();
        fechaISO = raw;
        fechaPagoAMostrar = raw;
      }
      
      resultados.push({
        filaReal: i + 1,
        fecha: fechaPagoAMostrar,
        fechaISO: fechaISO,
        responsable: fila[1] || "",
        miembro: fila[2] || "",
        concepto: fila[3] || "",
        esCuota: fila[4] || "",
        formaDePago: fila[5] || "",
        valor: fila[6] !== undefined && fila[6] !== "" ? fila[6] : 0,
        saldo: fila[8] !== undefined && fila[8] !== "" ? fila[8] : 0,
        observaciones: fila[9] || "",
        codigo: fila[10] || "",
        fechaRegistro: fechaRegistroExacta
      });
    }
  }
  
  return { datos: resultados };
}

function eliminarRegistro(filaReal) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const hojaBase = ss.getSheetByName("Base");
    
    if (!hojaBase) return { exito: false, mensaje: "No se encontró la hoja 'Base'." };
    
    // Ubicamos dinámicamente la columna "Anulado" (fallback columna M = 13)
    const headers = hojaBase.getRange(1, 1, 1, hojaBase.getLastColumn()).getValues()[0];
    const colAnulado = headers.indexOf("Anulado") !== -1 ? headers.indexOf("Anulado") + 1 : 13;
    hojaBase.getRange(filaReal, colAnulado).setValue("SI");
    
    // Actualizamos el mensaje de éxito para que refleje la nueva acción
    return { exito: true, mensaje: "El registro fue anulado correctamente." };
  } catch (e) {
    return { exito: false, mensaje: "Error al intentar anular el registro: " + e.toString() };
  }
}


// ==========================================
// FUNCIONES PARA DATOS POR GRUPO
// ==========================================

function mostrarDatosGrupos() {
  const html = HtmlService.createTemplateFromFile('DatosGrupos')
      .evaluate()
      .setWidth(1100)
      .setHeight(700)
      .setTitle('Gestión de Grupos e Instructores');
  
  SpreadsheetApp.getUi().showModalDialog(html, ' ');
}

function getDatosAgrupados() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("Referencias");
  if (!sheet) return [];

  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  
  const idxConcepto = headers.indexOf("Concepto Pago");
  const idxGrupo = headers.indexOf("Nombre de Grupo");
  const idxInst1 = headers.indexOf("Instructor 1"); 
  const idxInst2 = headers.indexOf("Instructor 2");
  const idxMiembro = headers.indexOf("Miembro_Aspirante");
  const idxCorreo2 = headers.indexOf("Correo 2");
  const idxSaldo = headers.indexOf("Saldo Actual");

  function buscarCorreo(nombreInstructor) {
    if (!nombreInstructor) return "#";
    const busqueda = nombreInstructor.toString().toLowerCase().trim();
    const palabras = busqueda.split(/\s+/);
    
    for (let i = 1; i < data.length; i++) {
      const miembro = data[i][idxMiembro] ? data[i][idxMiembro].toString().toLowerCase().trim() : "";
      const correo = data[i][idxCorreo2] ? data[i][idxCorreo2].toString().trim() : "";
      
      if (miembro && correo) {
        const coincide = palabras.every(palabra => miembro.includes(palabra));
        if (coincide) {
          return correo;
        }
      }
    }
    return "#";
  }

  const correosEncontrados = {};
  const grupos = {};
  
  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const concepto = row[idxConcepto];
    
    if (concepto === "Membresía" || concepto === "Primer Nivel") {
      const nombreGrupo = row[idxGrupo] ? row[idxGrupo].toString().trim() : "";
      
      if (!nombreGrupo || nombreGrupo === "") {
        continue;
      }
      
      if (!grupos[nombreGrupo]) {
        const nInst1 = row[idxInst1] ? row[idxInst1].toString().trim() : "";
        const nInst2 = row[idxInst2] ? row[idxInst2].toString().trim() : "";

        if (nInst1 && !correosEncontrados[nInst1]) correosEncontrados[nInst1] = buscarCorreo(nInst1);
        if (nInst2 && !correosEncontrados[nInst2]) correosEncontrados[nInst2] = buscarCorreo(nInst2);

        grupos[nombreGrupo] = {
          nombre: nombreGrupo,
          instructor1: nInst1,
          correoInst1: correosEncontrados[nInst1] || "#",
          instructor2: nInst2,
          correoInst2: correosEncontrados[nInst2] || "#",
          miembros: []
        };
      }
      
      grupos[nombreGrupo].miembros.push({
        nombre: row[idxMiembro],
        saldo: row[idxSaldo] !== undefined ? row[idxSaldo] : 0
      });
    }
  }
  
  const gruposArray = Object.values(grupos);
  
  gruposArray.forEach(grupo => {
    let asunto = "Reporte de Saldos - " + grupo.nombre;
    
    // Aquí omitimos las líneas de "Nombre    Saldo"
    let cuerpo = "Hola,\n\nAquí tienes el reporte de saldos para los miembros de " + grupo.nombre + ":\n\n";
    
    grupo.miembros.forEach(miembro => {
      let saldoFormateado = !isNaN(miembro.saldo) ? Number(miembro.saldo).toFixed(2) : '0.00';
      cuerpo += miembro.nombre + " \t\t $" + saldoFormateado + "\n";
    });
    
    cuerpo += "\nSaludos.";

    grupo.asuntoEncoded = encodeURIComponent(asunto);
    grupo.cuerpoEncoded = encodeURIComponent(cuerpo);
  });
  
  return gruposArray;
}