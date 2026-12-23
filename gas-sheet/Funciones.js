
function autoSort() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ws = ss.getSheetByName("Referencias");
  const range = ws.getRange(2,1,ws.getLastRow()-1,ws.getLastColumn());

range.sort([{column:14,ascending:true},{column:2,ascending:true}]);
  
}


function sendEmailsTest() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("SendEmail"); // Change "Sheet1" to your sheet name
  var dataRange = sheet.getDataRange();
  var data = dataRange.getValues();
  var templateMensaje = sheet.getRange(1, 7).getValue();

  // Assuming your data starts from row 2 (after headers)
  for (var i = 1; i < data.length; i++) {
    var row = data[i];
    var nombreCorreo = row[4]; // Column A for email address
    var subject = "Disculpas por correo enviado esta mañana por error";   
    var recipient = row[1];     
    var saldoActual = row[2];
    var coutas = row[3]; 
    var emailText = templateMensaje.replace("{name}",nombreCorreo);
    //var emailText = templateMensaje.replace("{name}",nombreCorreo).replace("{saldo}",saldoActual);
    if (coutas > 0) {
    if (recipient) { // Check if there's an email address
      //MailApp.sendEmail(recipient, subject, emailText);
      MailApp.sendEmail({name:"Secretaria de Economia", to:recipient,replyTo:"economiast@acropolis.org.sv",subject:subject,body:emailText});
    }}
  
     Utilities.sleep(3000); 
  }
}

function sendEmails() {
 var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName("SendEmail"); // Change "Sheet1" to your sheet name
 var dataRange = sheet.getDataRange();
 var data = dataRange.getValues();
 var templateMensaje = sheet.getRange(1, 7).getValue();


 // Assuming your data starts from row 2 (after headers)
 for (var i = 1; i < data.length; i++) {
   var row = data[i];
   var nombreCorreo = row[4]; // Column A for email address
   var subject = "Notificacion de Estado de Cuenta – Nueva Acrópolis";  
   var recipient = row[1];    
   var saldoActual = row[2];
   var coutas = row[3];
   //var emailText = templateMensaje.replace("{name}",nombreCorreo).replace("{saldo}",saldoActual);
   const htmlBody = `
  <html>
<style>
div {
  text-align: justify;
  text-justify: inter-word;
}
</style>
    <body style="font-family: Arial, sans-serif;">

      <p><b>Asunto:</b> Estado de Cuenta – Nueva Acrópolis</p>
      <p>Hola ${nombreCorreo},</p>
    

      <div>Te compartimos el estado de cuenta correspondiente a tu membresía a la fecha, y
      aprovechamos para recordarte que tu aporte es esencial para que podamos continuar con 
      nuestras actividades filosóficas, culturales y de voluntariado.</div>
      
      <p><b>Estado de Cuenta:</b></p>
      
      <ul>
        <li><b>Monto a Pagar:</b> ${saldoActual}</li>
        <li><b>Fecha de Vencimiento:</b> 5 de cada mes.</li>
        </ul>




      <p>Ponemos a tu disposición los siguientes métodos de pago:</p>
    

      <p>Pago directo en Págala, con tarjetas de débito y crédito, sin cargos de comisión</p>
      <p><p>Link: <a href="https://plataforma.pagala.net/buy/916f6e42-c118-4fc6-8329-cacd9e3f85e9">Pagala.net</a></p></p>
      
      <p>Abono a cuenta de Banco, transferencia directa o transferencia 365:</p>
      <p>(No olvides enviarnos tu comprobante)</p>
      <ul>
        <li><b>Banco:</b> Banco Cuscatlan</li>
        <li><b>Tipo de cuenta:</b> Cuenta Corriente</li>
        <li><b>Personería:</b> Persona Jurídica</li>
        <li><b>A favor de:</b> Asociacion Cultural Nueva Acrópolis</li>
        <li><b>No Cuenta:</b> 001301000064267</li>
        <li><b>Correo:</b> economiast@acropolis.org.sv</li>
        </ul>
      <p>Tu contribución permite que sigamos creciendo comprometidos con vivir la filosofía de forma práctica.</p>
      <div>Si ya realizaste tu pago, por favor ignora este mensaje.
      Si tienes alguna duda, puedes responder directamente a este correo y con gusto te apoyaremos.
.</div>
      <p>¡Gracias por ser parte de Nueva Acrópolis!</p>
      
      <p><b>Secretaría de Economía</b></p>
      <p>Nueva Acropolis</p>
    </body>
  </html>
`;
   const options = {
  htmlBody: htmlBody,
  replyTo: "economiast@acropolis.org.sv",
  // You can add CC, BCC, or other options here if needed
};


   if (coutas > 0) {
   if (recipient) { // Check if there's an email address
     GmailApp.sendEmail(recipient, subject, "", options);
   }}
     Utilities.sleep(3000);
 }
}

// ==========================================
// FUNCIONES PARA EXPORTAR DATOS DE HOJA BASE
// ==========================================


/**
 * Despliega el diálogo HTML.
 */
function mostrarFormularioExportacion() {
  const html = HtmlService.createHtmlOutputFromFile('FormularioExportacion')
    .setWidth(400)
    .setHeight(300)
    .setTitle('Exportar por Rango de Fechas');
  SpreadsheetApp.getUi().showModalDialog(html, 'Exportación de datos  hoja Base');
}

/**
 * Función principal que filtra y exporta los datos.
 */
function procesarExportacion(fechaInicio, fechaFin) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hojaBase = ss.getSheetByName("Base");
  
  if (!hojaBase) {
    throw new Error("No se encontró la hoja 'Base'.");
  }

  const datos = hojaBase.getDataRange().getValues();
  const cabecera = datos.shift() || [];
  const anuladoIdx = cabecera.indexOf("Anulado") !== -1 ? cabecera.indexOf("Anulado") : 12;
  
  const fInicio = new Date(fechaInicio);
  const fFin = new Date(fechaFin);

  const datosFiltrados = datos.filter(fila => {
    const fechaFila = new Date(fila[0]);
    const estadoAnulado = String(fila[anuladoIdx] || "").trim().toUpperCase(); 
    
    return fechaFila >= fInicio && fechaFila <= fFin && estadoAnulado !== "SI";
  });

  if (datosFiltrados.length === 0) {
    return "No se encontraron datos en ese rango de fechas.";
  }

  const nuevaSS = SpreadsheetApp.create("Exportación_" + fechaInicio + "_al_" + fechaFin);
  const destino = nuevaSS.getSheets()[0];

  destino.getRange(1, 1, 1, cabecera.length).setValues([cabecera]);
  destino.getRange(2, 1, datosFiltrados.length, cabecera.length).setValues(datosFiltrados);

  return nuevaSS.getUrl();
}