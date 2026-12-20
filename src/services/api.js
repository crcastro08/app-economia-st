const GAS_URL = "https://script.google.com/macros/s/AKfycbwOtEVxT4iRguVEH7t5uqev7xhDgDXfJewpxU6Lw0TdQlSBvXKFUnqos95WmYf7eCzd/exec";
const TOKEN = "MiClaveSecreta1234";

export const fetchInitialData = async () => {
  try {
    const response = await fetch(`${GAS_URL}?token=${TOKEN}`);
    if (!response.ok) throw new Error("Error en la red");
    return await response.json();
  } catch (error) {
    console.error("Fetch error:", error);
    throw error;
  }
};

export const saveRecord = async (data) => {
  try {
    await fetch(GAS_URL, {
      method: "POST",
      mode: "no-cors", // Requerido para GAS en algunos navegadores, pero limita la respuesta
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        token: TOKEN,
        data: data
      })
    });

    // Con no-cors no podemos leer el body, pero GAS suele procesarlo.
    // Una mejor forma es usar redirecciones en GAS o un proxy, 
    // pero para simplicidad diremos que se envió.
    return { message: "Registro enviado con éxito" };
  } catch (error) {
    console.error("Save error:", error);
    throw error;
  }
};

// Alternativa para leer respuesta POST de GAS (usando fetch estándar si GAS está configurado con CORS)
export const saveRecordWithResponse = async (data) => {
  const response = await fetch(GAS_URL, {
    method: "POST",
    body: JSON.stringify({
      token: TOKEN,
      data: data
    })
  });
  return await response.json();
};

export const fetchRecordsByDate = async (dateStr) => {
  try {
    const response = await fetch(`${GAS_URL}?token=${encodeURIComponent(TOKEN)}&fecha=${encodeURIComponent(dateStr)}`);
    if (!response.ok) throw new Error("Error en la consulta de Google Sheets");
    const results = await response.json();
    if (results.error) throw new Error(results.error);

    // Map Sheet response columns (Fecha, Miembro, Concepto, Medio_Pago, Valor)
    // plus optional full editable fields returned by the unified GAS backend
    return results.map(row => ({
      fila: row.fila ?? null,
      fecha: row.Fecha || "",
      responsable: row.Responsable || "",
      miembro: row.Miembro || "",
      concepto: row.Concepto || "",
      esCuota: row.Es_Cuota || "",
      medioPago: row.Medio_Pago || "",
      valor: parseFloat(row.Valor) || 0,
      saldo: row.Saldo !== undefined && row.Saldo !== "" ? parseFloat(row.Saldo) || 0 : 0,
      observaciones: row.Observaciones || "",
      codigo: row.Codigo || "",
      fechaRegistro: row.Fecha_Registro || ""
    }));
  } catch (error) {
    console.error("Fetch by date error:", error);
    throw error;
  }
};

export const updateRecord = async (recordData) => {
  try {
    const response = await fetch(GAS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain;charset=utf-8",
      },
      body: JSON.stringify({
        token: TOKEN,
        action: "editar",
        data: recordData
      })
    });
    if (!response.ok) throw new Error("Error de red al actualizar el registro");
    const result = await response.json();
    if (result.error || result.ok === false) {
      throw new Error(result.error || "No se pudo actualizar el registro");
    }
    return result;
  } catch (error) {
    console.error("Update error:", error);
    throw error;
  }
};

export const fetchRecordsByMember = async (memberName) => {
  try {
    const response = await fetch(`${GAS_URL}?token=${encodeURIComponent(TOKEN)}&miembro=${encodeURIComponent(memberName)}`);
    if (!response.ok) throw new Error("Error en la consulta de Google Sheets");
    const results = await response.json();
    if (results && results.error) throw new Error(results.error);
    if (!Array.isArray(results)) throw new Error("La respuesta de Google Sheets no es válida.");

    const records = results.map(row => ({
      fecha: row.Fecha ? String(row.Fecha).split("T")[0].split(" ")[0].trim() : "",
      miembro: row.Miembro || "",
      concepto: row.Concepto || "",
      valor: typeof row.Valor === "number"
        ? row.Valor
        : parseFloat(String(row.Valor || 0).replace(/[$,]/g, "")) || 0
    }));

    const toTimestamp = (fecha) => {
      if (!fecha) return 0;
      const parsed = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
        ? new Date(`${fecha}T12:00:00`).getTime()
        : new Date(fecha).getTime();
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    records.sort((a, b) => toTimestamp(b.fecha) - toTimestamp(a.fecha));
    return records;
  } catch (error) {
    console.error("Fetch by member error:", error);
    throw error;
  }
};
