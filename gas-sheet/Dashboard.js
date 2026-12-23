
function mostrarDashboard() {
  const html = HtmlService.createHtmlOutputFromFile('Dahboard')
      .setWidth(1200)
      .setHeight(800);
  SpreadsheetApp.getUi().showModalDialog(html, 'Dashboard de Economía');
}

function getDashboardData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  
  // 1. OBTENER TARGET Y LISTA DE CÓDIGOS DE "Auxiliar"
  let targetValue = 2000;
  let codigosLista = [];
  const sheetAuxiliar = ss.getSheetByName("Auxiliar");
  
  if (sheetAuxiliar) {
    // Obtener Target (F2)
    const cellF2 = sheetAuxiliar.getRange("F2").getValue();
    if (!isNaN(cellF2) && cellF2 > 0) {
      targetValue = Number(cellF2);
    }
    
    // Obtener Códigos de C1:C20 (limpiando celdas vacías)
    const codigosRango = sheetAuxiliar.getRange("C1:C20").getValues();
    codigosLista = codigosRango.map(row => row[0]).filter(val => val !== "");
  }

  // 2. OBTENER LOS DATOS PRINCIPALES DE LA HOJA "Base"
  const sheet = ss.getSheetByName("Base");
  if (!sheet) return { target: targetValue, codigos: codigosLista, data: [] };
  
  const data = sheet.getDataRange().getValues();
  const headers = data.shift() || []; // Eliminar encabezados
  const anuladoIdx = headers.indexOf("Anulado") !== -1 ? headers.indexOf("Anulado") : 12;
  
  const processedData = data
    .filter(row => {
      // Validaciones para mantener la fila:
      // 1. La columna A (índice 0) debe ser una fecha válida
      const esFechaValida = row[0] instanceof Date;
      // 2. La columna C (índice 2) NO debe ser "Membresias Pendientes"
      const noEsPendiente = String(row[2]).trim() !== "Membresias Pendientes";
      // 3. La columna Anulado (índice 12 / columna M) NO debe ser "SI"
      const noEsAnulado = String(row[anuladoIdx] || "").trim().toUpperCase() !== "SI";

      return esFechaValida && noEsPendiente && noEsAnulado;
    })
    .map(row => {
      const medio = String(row[5] || "").trim();
      const totalVal = Number(row[7]) || 0;
      return {
        fecha: row[0].toISOString(),
        concepto: row[3] || "Otros",
        efectivo: medio === "Efectivo" ? totalVal : 0,
        tarjeta: medio === "Tarjeta" ? totalVal : 0,
        transferencia: medio === "Transferencia" ? totalVal : 0,
        pagala: medio === "Pagala" ? totalVal : 0,
        payway: medio === "PayWay" ? totalVal : 0,
        total: totalVal,
        codigo: String(row[10] || "").trim() // Extraer la Columna K (Código)
      };
    });

  return {
    target: targetValue,
    codigos: codigosLista,
    data: processedData
  };
}