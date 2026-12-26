import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { fetchInitialData, saveRecord, fetchRecordsByDate, fetchRecordsByMember, updateRecord } from './services/api';

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-");
    return `${d}/${m}/${y}`;
  }
  return dateStr;
};

const getElSalvadorDate = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/El_Salvador',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const get = (type) => parts.find(p => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
};

function App() {
  const [activeTab, setActiveTab] = useState("registro");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState({ responsables: [], conceptos: [], miembros: [], categoriasLista: [] });
  const [search, setSearch] = useState("");
  const [showSuggestions, setShowSuggestions] = useState(false);
  const autocompleteRef = useRef(null);

  // States for query tab
  const [queryDate, setQueryDate] = useState(getElSalvadorDate);
  const [queryResults, setQueryResults] = useState([]);
  const [queryLoading, setQueryLoading] = useState(false);
  const [queryError, setQueryError] = useState(null);
  const [showFullReport, setShowFullReport] = useState(false);

  // States for member query tab
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberQuery, setSelectedMemberQuery] = useState("");
  const [showMemberSuggestions, setShowMemberSuggestions] = useState(false);
  const [memberRecords, setMemberRecords] = useState([]);
  const [memberLoading, setMemberLoading] = useState(false);
  const [memberError, setMemberError] = useState(null);
  const memberAutocompleteRef = useRef(null);
  const memberRequestIdRef = useRef(0);

  // States for editing a queried record
  const [editingRecord, setEditingRecord] = useState(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState(null);
  const [showEditMemberSuggestions, setShowEditMemberSuggestions] = useState(false);
  const editMemberAutocompleteRef = useRef(null);
  
  const [formData, setFormData] = useState(() => ({
    fecha: getElSalvadorDate(),
    responsable: "",
    miembro: "",
    correo: "",
    concepto: "",
    esCuota: "",
    valor: "",
    formaDePago: "Efectivo",
    observaciones: "",
    codigo: "",
    enviarCorreo: true,
    radioFila: "1",
    cat2: ""
  }));

  const [memberDetails, setMemberDetails] = useState({
    categoria: "-",
    cuota: 0,
    saldo: 0,
    pendientes: 0
  });

  const [memberDetails2, setMemberDetails2] = useState({
    cuota: 0,
    saldo: 0,
    pendientes: 0
  });

  useEffect(() => {
    const init = async () => {
      try {
        const result = await fetchInitialData();
        if (result && Array.isArray(result.responsables)) {
          setData(result);
        } else {
          throw new Error(result?.error || "Respuesta inválida del servidor");
        }
      } catch (e) {
        console.error(e);
        alert("Error cargando datos. Verifique la URL de GAS y el Token: " + e.message);
      } finally {
        setLoading(false);
      }
    };
    init();

    const handleClickOutside = (event) => {
      if (autocompleteRef.current && !autocompleteRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
      if (memberAutocompleteRef.current && !memberAutocompleteRef.current.contains(event.target)) {
        setShowMemberSuggestions(false);
      }
      if (editMemberAutocompleteRef.current && !editMemberAutocompleteRef.current.contains(event.target)) {
        setShowEditMemberSuggestions(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleQuery = useCallback(async () => {
    setQueryLoading(true);
    setQueryError(null);
    try {
      const records = await fetchRecordsByDate(queryDate);
      setQueryResults(records);
    } catch (err) {
      console.error(err);
      setQueryError("Error al consultar Google Sheets. Verifique la conexión.");
    } finally {
      setQueryLoading(false);
    }
  }, [queryDate]);

  useEffect(() => {
    if (activeTab === "consulta") {
      Promise.resolve().then(() => {
        handleQuery();
      });
    }
  }, [activeTab, handleQuery]);

  // Grouped sums calculation
  const groupedSums = useMemo(() => {
    const sums = {};
    queryResults.forEach(r => {
      const method = r.medioPago || "Especies";
      sums[method] = (sums[method] || 0) + (r.valor || 0);
    });
    return sums;
  }, [queryResults]);

  const totalGeneral = useMemo(() => {
    return queryResults.reduce((acc, curr) => acc + (curr.valor || 0), 0);
  }, [queryResults]);

  const getMethodClass = (method) => {
    if (!method) return "especies";
    const m = method.toLowerCase();
    if (m.includes("efectivo")) return "efectivo";
    if (m.includes("tarjeta")) return "tarjeta";
    if (m.includes("transfer")) return "transferencia";
    if (m.includes("pagala")) return "pagala";
    if (m.includes("payway")) return "payway";
    return "especies";
  };

  const filteredMiembros = useMemo(() => {
    if (!search) return [];
    return data.miembros.filter(m => 
      m.nombre.toLowerCase().includes(search.toLowerCase())
    ).slice(0, 10);
  }, [search, data.miembros]);

  const uniqueMemberNames = useMemo(() => {
    const names = (data.miembros || []).map(m => m.nombre).filter(Boolean);
    return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b, 'es'));
  }, [data.miembros]);

  const filteredMemberQueryList = useMemo(() => {
    const term = memberSearch.trim().toLowerCase();
    if (!term) return uniqueMemberNames;
    return uniqueMemberNames.filter(name => name.toLowerCase().includes(term));
  }, [uniqueMemberNames, memberSearch]);

  const handleMemberQuery = useCallback(async (memberName) => {
    if (!memberName) return;
    const reqId = ++memberRequestIdRef.current;
    setMemberLoading(true);
    setMemberError(null);
    try {
      const records = await fetchRecordsByMember(memberName);
      if (reqId === memberRequestIdRef.current) {
        setMemberRecords(records);
      }
    } catch (err) {
      console.error(err);
      if (reqId === memberRequestIdRef.current) {
        setMemberError(err.message || "Error al consultar Google Sheets. Verifique la conexión.");
      }
    } finally {
      if (reqId === memberRequestIdRef.current) {
        setMemberLoading(false);
      }
    }
  }, []);

  const handleSelectMemberQuery = (name) => {
    setSelectedMemberQuery(name);
    setMemberSearch(name);
    setShowMemberSuggestions(false);
    handleMemberQuery(name);
  };

  const filteredEditMemberList = useMemo(() => {
    if (!editingRecord) return [];
    const term = (editingRecord.miembro || "").trim().toLowerCase();
    if (!term) return uniqueMemberNames.slice(0, 10);
    return uniqueMemberNames.filter(name => name.toLowerCase().includes(term)).slice(0, 10);
  }, [uniqueMemberNames, editingRecord]);

  const handleOpenEdit = (row) => {
    setEditError(null);
    setShowEditMemberSuggestions(false);
    const rowFecha = row.fecha ? row.fecha.split('T')[0].split(' ')[0] : queryDate;
    setEditingRecord({
      fila: row.fila,
      fecha: rowFecha,
      responsable: row.responsable || "",
      miembro: row.miembro || "",
      concepto: row.concepto || "",
      esCuota: row.esCuota || "",
      formaDePago: row.medioPago || "Efectivo",
      valor: row.valor ?? 0,
      saldo: row.saldo ?? 0,
      observaciones: row.observaciones || "",
      codigo: row.codigo || "",
      original: {
        fecha: rowFecha,
        miembro: row.miembro || "",
        fechaRegistro: row.fechaRegistro || ""
      }
    });
  };

  const handleEditConceptoChange = (newConcepto) => {
    const c = (data.conceptos || []).find(x => x.concepto === newConcepto);
    setEditingRecord(prev => {
      if (!prev) return prev;
      const esCuota = c && c.esCuota ? c.esCuota.toLowerCase() : prev.esCuota;
      let codigo = prev.codigo;
      if (prev.formaDePago === "Especies") {
        codigo = "";
      } else if (esCuota === "si") {
        const miem = (data.miembros || []).find(x => x.nombre === prev.miembro);
        if (miem && miem.codigoRef) codigo = miem.codigoRef;
      } else if (c && c.codigoAux !== undefined) {
        codigo = c.codigoAux;
      }
      return { ...prev, concepto: newConcepto, esCuota, codigo };
    });
  };

  const handleEditSelectMember = (name) => {
    setShowEditMemberSuggestions(false);
    setEditingRecord(prev => {
      if (!prev) return prev;
      let codigo = prev.codigo;
      if (prev.formaDePago === "Especies") {
        codigo = "";
      } else if ((prev.esCuota || "").toLowerCase() === "si") {
        const miem = (data.miembros || []).find(x => x.nombre === name);
        if (miem && miem.codigoRef) codigo = miem.codigoRef;
      }
      return { ...prev, miembro: name, codigo };
    });
  };

  const handleEditFormaPagoChange = (newForma) => {
    setEditingRecord(prev => {
      if (!prev) return prev;
      if (newForma === "Especies") {
        return { ...prev, formaDePago: newForma, codigo: "" };
      }
      let codigo = prev.codigo;
      if (!codigo) {
        const c = (data.conceptos || []).find(x => x.concepto === prev.concepto);
        const esCuota = (prev.esCuota || (c && c.esCuota ? c.esCuota : "")).toLowerCase();
        if (esCuota === "si") {
          const miem = (data.miembros || []).find(x => x.nombre === prev.miembro);
          if (miem && miem.codigoRef) codigo = miem.codigoRef;
        } else if (c && c.codigoAux !== undefined) {
          codigo = c.codigoAux;
        }
      }
      return { ...prev, formaDePago: newForma, codigo };
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingRecord) return;
    if (!editingRecord.responsable || !editingRecord.responsable.trim()) {
      setEditError("Debe seleccionar un responsable.");
      return;
    }
    if (!editingRecord.miembro || !editingRecord.miembro.trim()) {
      setEditError("Debe indicar un miembro.");
      return;
    }

    setEditSaving(true);
    setEditError(null);
    try {
      await updateRecord(editingRecord);
      setEditingRecord(null);
      await handleQuery();
      alert("Registro actualizado con éxito");
    } catch (err) {
      setEditError(err.message || "Error al guardar los cambios.");
    } finally {
      setEditSaving(false);
    }
  };

  const handleSelectMember = (nombre) => {
    setSearch(nombre);
    setShowSuggestions(false);
    const m = data.miembros.find(x => x.nombre === nombre);
    if (m) {
      setFormData(prev => ({ ...prev, miembro: nombre, correo: m.correo }));
      setMemberDetails({
        categoria: m.categoria,
        cuota: Math.round(m.cuota || 0),
        saldo: Math.round(m.saldoPendiente || 0),
        pendientes: Math.round(m.cuotasPendientes || 0)
      });
      
      // Auto-concepto logic - keeping it as requested
      let autoConc = "Membresía";
      if (m.categoria === "Refrigerios") autoConc = "Refrigerios";
      else if (m.categoria === "Primer Nivel") autoConc = "Primer Nivel";
      
      // Pass m.categoria directly to avoid stale state in updateConcepto/updateCodigo
      updateConcepto(autoConc, nombre, formData.radioFila, formData.cat2, m.categoria);
    }
  };

  const updateConcepto = (concName, memberName, radio, cat2, cat1Override) => {
    const c = data.conceptos.find(x => x.concepto === concName);
    const esCuota = c ? c.esCuota.toLowerCase() : "";
    
    const newCodigo = calculateCodigo(concName, esCuota, memberName, radio, cat2, cat1Override || memberDetails.categoria);
    setFormData(prev => ({ ...prev, concepto: concName, esCuota, codigo: newCodigo }));
  };

  const calculateCodigo = (concName, esCuota, memberName, radio, cat2, cat1, formaDePagoOverride) => {
    const forma = formaDePagoOverride !== undefined ? formaDePagoOverride : formData.formaDePago;
    if (forma === "Especies") return "";
    const catActiva = radio === "1" ? cat1 : cat2;
    const miem = data.miembros.find(x => x.nombre === memberName && x.categoria === catActiva);
    const conc = data.conceptos.find(x => x.concepto === concName);
    
    return (esCuota === "si") ? (miem ? miem.codigoRef : "") : (conc ? conc.codigoAux : "");
  };

  const updateCodigo = (concName, esCuota, memberName, radio, cat2) => {
    const newCodigo = calculateCodigo(concName, esCuota, memberName, radio, cat2, memberDetails.categoria);
    setFormData(prev => ({ ...prev, codigo: newCodigo }));
  };

  const handleCat2Change = (catName) => {
    setFormData(prev => ({ ...prev, cat2: catName, radioFila: "2" }));
    const m2 = data.miembros.find(x => x.nombre === formData.miembro && x.categoria === catName);
    if (m2) {
      setMemberDetails2({
        cuota: Math.round(m2.cuota || 0),
        saldo: Math.round(m2.saldoPendiente || 0),
        pendientes: Math.round(m2.cuotasPendientes || 0)
      });
    } else {
      setMemberDetails2({ cuota: 0, saldo: 0, pendientes: 0 });
    }
    updateCodigo(formData.concepto, formData.esCuota, formData.miembro, "2", catName);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.responsable) return alert("Seleccione un responsable");
    if (!formData.miembro) return alert("Seleccione un miembro");
    
    // Validation from original
    if (formData.codigo === "" && formData.formaDePago !== "Especies" && formData.concepto !== "Especies" && formData.concepto !== "Coacna") {
      return alert("El Campo Codigo esta vacio, es posible que el usuario no este registrado");
    }

    setLoading(true);
    try {
      const activeSaldo = formData.radioFila === "1" ? memberDetails.saldo : memberDetails2.saldo;
      const activeCuota = formData.radioFila === "1" ? memberDetails.cuota : memberDetails2.cuota;
      
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const fechaRegistro = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

      const payload = {
        ...formData,
        codigo: formData.formaDePago === "Especies" ? "" : formData.codigo,
        saldo: activeSaldo,
        cuota: activeCuota,
        fechaRegistro
      };
      
      // Save to Google Sheets (GAS)
      await saveRecord(payload);
      
      alert("Registro guardado con éxito");
      // Reset logic
      setSearch("");
      setFormData(prev => ({ ...prev, miembro: "", valor: "", observaciones: "" }));
      setMemberDetails({ categoria: "-", cuota: 0, saldo: 0, pendientes: 0 });
      setMemberDetails2({ cuota: 0, saldo: 0, pendientes: 0 });
    } catch (err) {
      alert("Error al guardar: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  const displayQueryDate = queryResults[0]?.fecha
    ? queryResults[0].fecha.split('T')[0].split(' ')[0]
    : queryDate;

  const canEditRows = queryResults.some(r => r.fila !== null && r.fila !== undefined);

  const renderQueryTable = () => (
    <div className="table-responsive">
      <table className="custom-table">
        <thead>
          <tr>
            <th>Miembro</th>
            <th>Concepto</th>
            <th>Medio Pago</th>
            <th className="text-right">Valor</th>
            {canEditRows && <th style={{ width: 40 }}></th>}
          </tr>
        </thead>
        <tbody>
          {queryResults.map((row, idx) => (
            <tr key={idx}>
              <td className="font-semibold">{row.miembro}</td>
              <td><span className="badge-concept">{row.concepto}</span></td>
              <td>
                <span className={`badge-method ${getMethodClass(row.medioPago)}`}>
                  {row.medioPago}
                </span>
              </td>
              <td className="font-bold text-right">${row.valor.toFixed(2)}</td>
              {canEditRows && (
                <td className="text-right">
                  {row.fila !== null && row.fila !== undefined && (
                    <button
                      type="button"
                      className="icon-edit-btn"
                      title="Editar registro"
                      aria-label="Editar registro"
                      onClick={() => handleOpenEdit(row)}
                    >
                      <svg fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                      </svg>
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderGroupedSums = () => (
    <div className="grouped-sums-container">
      <h3>Resumen por Medio de Pago</h3>
      <div className="sums-grid">
        {Object.entries(groupedSums).map(([method, sum]) => (
          <div key={method} className="sum-card">
            <span className="sum-method">{method}</span>
            <span className="sum-value">${sum.toFixed(2)}</span>
          </div>
        ))}
        <div className="sum-card total">
          <span className="sum-method">Total General</span>
          <span className="sum-value">${totalGeneral.toFixed(2)}</span>
        </div>
      </div>
    </div>
  );

  if (loading && !data.miembros.length) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh' }}>
        <div className="loader"></div>
        <p style={{ marginTop: '20px' }}>Iniciando Economía...</p>
      </div>
    );
  }

  return (
    <div className={`app-wrapper ${activeTab === 'consulta' || activeTab === 'miembro' ? 'wide' : ''}`}>
      <header style={{ textAlign: 'center', marginBottom: '20px' }}>
        <h1>App Economía</h1>
        <p className="subtitle">Registro de pagos y membresías</p>
      </header>

      {/* Selector de pestañas */}
      <div className="tabs-container">
        <button
          type="button"
          className={`tab-btn ${activeTab === 'registro' ? 'active' : ''}`}
          onClick={() => setActiveTab('registro')}
        >
          <svg style={{ width: 18, height: 18 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          Registro de Pago
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'consulta' ? 'active' : ''}`}
          onClick={() => setActiveTab('consulta')}
        >
          <svg style={{ width: 18, height: 18 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          Consulta por Fecha
        </button>
        <button
          type="button"
          className={`tab-btn ${activeTab === 'miembro' ? 'active' : ''}`}
          onClick={() => setActiveTab('miembro')}
        >
          <svg style={{ width: 18, height: 18 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
          Consulta Miembro
        </button>
      </div>

      {activeTab === 'registro' ? (
        <form onSubmit={handleSubmit}>
          <div className="glass-card">
            <div className="row">
              <div className="input-group">
                <label>Fecha</label>
                <input 
                  type="date" 
                  value={formData.fecha} 
                  onChange={e => setFormData({...formData, fecha: e.target.value})}
                />
              </div>
              <div className="input-group">
                <label>Responsable</label>
                <select 
                  value={formData.responsable} 
                  onChange={e => setFormData({...formData, responsable: e.target.value})}
                  required
                >
                  <option value="">Seleccione...</option>
                  {(data.responsables || []).map(r => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            </div>

            <div className="input-group">
              <label>Buscar Miembro</label>
              <div className="autocomplete-container" ref={autocompleteRef}>
                <input 
                  type="text" 
                  placeholder="Escriba nombre o apellido..."
                  value={search}
                  onChange={e => {
                    setSearch(e.target.value);
                    setShowSuggestions(true);
                  }}
                  onFocus={() => setShowSuggestions(true)}
                />
                {showSuggestions && filteredMiembros.length > 0 && (
                  <div className="suggestions-list">
                    {filteredMiembros.map((m, i) => (
                      <div 
                        key={i} 
                        className="suggestion-item"
                        onClick={() => handleSelectMember(m.nombre)}
                      >
                        {m.nombre} <span className="badge">{m.categoria}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="input-group">
              <label>Correo</label>
              <input type="text" value={formData.correo} readOnly style={{ opacity: 0.7 }} />
            </div>
          </div>

          <div className="glass-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
              <h3 style={{ fontSize: '14px', color: 'var(--accent-color)', textTransform: 'uppercase' }}>Detalles de Membresía</h3>
              <div className="checkbox-container">
                <input 
                  type="checkbox" 
                  checked={formData.enviarCorreo} 
                  onChange={e => setFormData({...formData, enviarCorreo: e.target.checked})}
                />
                <span style={{ fontSize: '12px' }}>Enviar Aviso</span>
              </div>
            </div>

            {/* Fila 1 */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '15px', marginBottom: '20px' }}>
              <input 
                type="radio" 
                name="fila" 
                value="1" 
                checked={formData.radioFila === "1"} 
                onChange={() => {
                  setFormData({...formData, radioFila: "1"});
                  updateCodigo(formData.concepto, formData.esCuota, formData.miembro, "1", formData.cat2);
                }}
                style={{ width: '24px', height: '24px', marginTop: '10px' }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 'bold' }}>{memberDetails.categoria}</div>
                <div className="member-details">
                  <div className="detail-item">
                    <div className="detail-label">Cuota</div>
                    <div className="detail-value">${memberDetails.cuota}</div>
                  </div>
                  <div className="detail-item">
                    <div className="detail-label">Saldo</div>
                    <div className="detail-value">${memberDetails.saldo}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Fila 2 */}
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '15px' }}>
              <input 
                type="radio" 
                name="fila" 
                value="2" 
                checked={formData.radioFila === "2"} 
                onChange={() => {
                  setFormData({...formData, radioFila: "2"});
                  updateCodigo(formData.concepto, formData.esCuota, formData.miembro, "2", formData.cat2);
                }}
                style={{ width: '24px', height: '24px', marginTop: '10px' }}
              />
              <div style={{ flex: 1 }}>
                <select 
                  value={formData.cat2} 
                  onChange={e => handleCat2Change(e.target.value)}
                  style={{ padding: '8px', marginBottom: '10px' }}
                >
                  <option value="">Otra Categoría...</option>
                  {(data.categoriasLista || []).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <div className="member-details">
                  <div className="detail-item">
                    <div className="detail-label">Cuota</div>
                    <div className="detail-value">${memberDetails2.cuota}</div>
                  </div>
                  <div className="detail-item">
                    <div className="detail-label">Saldo</div>
                    <div className="detail-value">${memberDetails2.saldo}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="glass-card">
            <div className="row">
              <div className="input-group">
                <label>Concepto</label>
                <select 
                  value={formData.concepto} 
                  onChange={e => updateConcepto(e.target.value, formData.miembro, formData.radioFila, formData.cat2)}
                  required
                >
                  <option value="">Seleccione...</option>
                  {(data.conceptos || []).map(c => <option key={c.concepto} value={c.concepto}>{c.concepto}</option>)}
                </select>
              </div>
              <div className="input-group">
                <label>Es Cuota</label>
                <input type="text" value={formData.esCuota} readOnly style={{ opacity: 0.7 }} />
              </div>
            </div>

            <div className="row">
              <div className="input-group">
                <label>Valor ($)</label>
                <input 
                  type="number" 
                  step="0.01" 
                  value={formData.valor}
                  onChange={e => setFormData({...formData, valor: e.target.value})}
                  required
                />
              </div>
              <div className="input-group">
                <label>Forma de Pago</label>
                <select 
                  value={formData.formaDePago} 
                  onChange={e => {
                    const newForma = e.target.value;
                    const newCodigo = calculateCodigo(
                      formData.concepto,
                      formData.esCuota,
                      formData.miembro,
                      formData.radioFila,
                      formData.cat2,
                      memberDetails.categoria,
                      newForma
                    );
                    setFormData(prev => ({ ...prev, formaDePago: newForma, codigo: newCodigo }));
                  }}
                >
                  <option>Efectivo</option>
                  <option>Tarjeta</option>
                  <option>Transferencia</option>
                  <option>Pagala</option>
                  <option>PayWay</option>
                  <option>Especies</option>
                </select>
              </div>
            </div>

            <div className="input-group">
              <label>Código Interno</label>
              <input type="text" value={formData.codigo} readOnly style={{ opacity: 0.7 }} />
            </div>

            <div className="input-group">
              <label>Observaciones</label>
              <textarea 
                rows="2" 
                value={formData.observaciones}
                onChange={e => setFormData({...formData, observaciones: e.target.value})}
              ></textarea>
            </div>

            <button type="submit" disabled={loading}>
              {loading ? <div className="loader" style={{ borderTopColor: '#fff' }}></div> : "Guardar Registro"}
            </button>
          </div>
        </form>
      ) : activeTab === 'consulta' ? (
        <div style={{ animation: 'slideUp 0.5s ease-out' }}>
          <div className="glass-card">
            <div className="query-filter-card">
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label>Fecha de Consulta</label>
                <input 
                  type="date" 
                  value={queryDate} 
                  onChange={e => setQueryDate(e.target.value)}
                />
              </div>
              <button 
                type="button" 
                onClick={() => handleQuery()} 
                disabled={queryLoading}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
              >
                {queryLoading ? (
                  <div className="loader" style={{ width: 18, height: 18, borderTopColor: '#fff' }}></div>
                ) : (
                  <>
                    <svg style={{ width: 18, height: 18 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    Buscar
                  </>
                )}
              </button>
            </div>
          </div>

          {queryLoading && queryResults.length === 0 ? (
            <div className="glass-card">
              <div className="status-box">
                <div className="loader" style={{ width: 36, height: 36 }}></div>
                <p>Cargando registros desde Google Sheets...</p>
              </div>
            </div>
          ) : queryError ? (
            <div className="glass-card">
              <div className="status-box error">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
                <p>{queryError}</p>
                <button type="button" onClick={() => handleQuery()} style={{ width: 'auto', padding: '8px 20px', fontSize: 14 }}>Reintentar</button>
              </div>
            </div>
          ) : queryResults.length === 0 ? (
            <div className="glass-card">
              <div className="status-box">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                </svg>
                <p>No se encontraron registros para la fecha seleccionada.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="glass-card" style={{ padding: '16px', overflow: 'hidden' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', padding: '0 8px', flexWrap: 'wrap', gap: '8px' }}>
                  <div>
                    <h3 style={{ fontSize: '13px', color: 'var(--accent-color)', textTransform: 'uppercase', margin: 0, fontWeight: 600, letterSpacing: '1px' }}>
                      Registros Encontrados
                    </h3>
                    <span style={{ fontSize: '12px', fontWeight: 600, opacity: 0.8 }}>
                      Fecha: {displayQueryDate}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="expand-btn"
                    onClick={() => setShowFullReport(true)}
                  >
                    <svg style={{ width: 15, height: 15 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" />
                    </svg>
                    Ampliar
                  </button>
                </div>
                {renderQueryTable()}
              </div>

              {renderGroupedSums()}
            </>
          )}
        </div>
      ) : (
        <div style={{ animation: 'slideUp 0.5s ease-out' }}>
          <div className="glass-card" style={{ position: 'relative', zIndex: 20 }}>
            <div className="input-group" style={{ marginBottom: 0 }}>
              <label>Filtrar por Miembro</label>
              <div className="autocomplete-container" ref={memberAutocompleteRef}>
                <input
                  type="text"
                  placeholder="Selecciona o busca un miembro..."
                  value={memberSearch}
                  onChange={e => {
                    setMemberSearch(e.target.value);
                    setShowMemberSuggestions(true);
                  }}
                  onFocus={() => setShowMemberSuggestions(true)}
                />
                {showMemberSuggestions && filteredMemberQueryList.length > 0 && (
                  <div className="suggestions-list">
                    {filteredMemberQueryList.map((name, idx) => (
                      <div
                        key={idx}
                        className="suggestion-item"
                        onClick={() => handleSelectMemberQuery(name)}
                      >
                        {name}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {!selectedMemberQuery ? (
            <div className="glass-card">
              <div className="status-box">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <p>Selecciona un miembro en el buscador superior para cargar los movimientos de su cuenta.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="info-banner">
                <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                <p>Mostrando datos de los últimos 12 meses (incluido el mes actual) obtenidos de Google Sheets. Se omiten los registros anulados.</p>
              </div>

              {memberLoading ? (
                <div className="glass-card">
                  <div className="status-box">
                    <div className="loader" style={{ width: 36, height: 36 }}></div>
                    <p>Cargando registros desde Google Sheets...</p>
                  </div>
                </div>
              ) : memberError ? (
                <div className="glass-card">
                  <div className="status-box error">
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                    </svg>
                    <p>{memberError}</p>
                    <button type="button" onClick={() => handleMemberQuery(selectedMemberQuery)} style={{ width: 'auto', padding: '8px 20px', fontSize: 14 }}>Reintentar</button>
                  </div>
                </div>
              ) : memberRecords.length === 0 ? (
                <div className="glass-card">
                  <div className="status-box">
                    <svg fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <p>No se encontraron movimientos de economía para este miembro en los últimos 12 meses.</p>
                  </div>
                </div>
              ) : (
                <div className="glass-card" style={{ padding: '16px', overflow: 'hidden' }}>
                  <div style={{ marginBottom: '14px', padding: '0 8px' }}>
                    <h3 style={{ fontSize: '13px', color: 'var(--accent-color)', textTransform: 'uppercase', margin: 0, fontWeight: 600, letterSpacing: '1px' }}>
                      Registros Encontrados
                    </h3>
                    <div style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '4px' }}>
                      Miembro: {selectedMemberQuery}
                    </div>
                  </div>
                  <div className="table-responsive">
                    <table className="custom-table member-table">
                      <thead>
                        <tr>
                          <th>Fecha</th>
                          <th>Concepto</th>
                          <th className="text-right">Valor</th>
                        </tr>
                      </thead>
                      <tbody>
                        {memberRecords.map((row, idx) => (
                          <tr key={idx}>
                            <td>{formatDisplayDate(row.fecha)}</td>
                            <td><span className="badge-concept">{row.concepto}</span></td>
                            <td className="font-bold text-right">${row.valor.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="table-footer">
                    Total registros: {memberRecords.length}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {showFullReport && activeTab === "consulta" && queryResults.length > 0 && (
        <div className="fullscreen-modal" role="dialog" aria-modal="true" aria-label="Detalle completo de registros">
          <div className="fullscreen-modal-header">
            <div className="fullscreen-modal-title">
              <h2>Registros Encontrados</h2>
              <span>Fecha: {displayQueryDate} • {queryResults.length} registros</span>
            </div>
            <button
              type="button"
              className="close-modal-btn"
              onClick={() => setShowFullReport(false)}
            >
              <svg style={{ width: 16, height: 16 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
              Cerrar
            </button>
          </div>
          <div className="fullscreen-modal-body">
            {renderQueryTable()}
            {renderGroupedSums()}
          </div>
        </div>
      )}

      {editingRecord && (
        <div className="edit-modal-overlay" role="dialog" aria-modal="true" aria-label="Editar Registro">
          <div className="edit-modal-card">
            <div className="edit-modal-header">
              <h2>Editar Registro</h2>
              <button
                type="button"
                className="close-modal-btn"
                onClick={() => setEditingRecord(null)}
                disabled={editSaving}
              >
                <svg style={{ width: 16, height: 16 }} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
                Cerrar
              </button>
            </div>

            {editError && <div className="edit-error-banner">{editError}</div>}

            <form onSubmit={handleSaveEdit}>
              <div className="row">
                <div className="input-group">
                  <label>Fecha</label>
                  <input
                    type="date"
                    value={editingRecord.fecha}
                    onChange={e => setEditingRecord({ ...editingRecord, fecha: e.target.value })}
                    required
                  />
                </div>
                <div className="input-group">
                  <label>Responsable</label>
                  <select
                    value={editingRecord.responsable}
                    onChange={e => setEditingRecord({ ...editingRecord, responsable: e.target.value })}
                    required
                  >
                    <option value="">Seleccione...</option>
                    {editingRecord.responsable && !(data.responsables || []).includes(editingRecord.responsable) && (
                      <option value={editingRecord.responsable}>{editingRecord.responsable}</option>
                    )}
                    {(data.responsables || []).map(r => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="input-group">
                <label>Miembro</label>
                <div className="autocomplete-container" ref={editMemberAutocompleteRef}>
                  <input
                    type="text"
                    value={editingRecord.miembro}
                    onChange={e => {
                      setEditingRecord({ ...editingRecord, miembro: e.target.value });
                      setShowEditMemberSuggestions(true);
                    }}
                    onFocus={() => setShowEditMemberSuggestions(true)}
                    required
                  />
                  {showEditMemberSuggestions && filteredEditMemberList.length > 0 && (
                    <div className="suggestions-list">
                      {filteredEditMemberList.map((name, idx) => (
                        <div
                          key={idx}
                          className="suggestion-item"
                          onClick={() => handleEditSelectMember(name)}
                        >
                          {name}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="row">
                <div className="input-group">
                  <label>Concepto</label>
                  <select
                    value={editingRecord.concepto}
                    onChange={e => handleEditConceptoChange(e.target.value)}
                    required
                  >
                    <option value="">Seleccione...</option>
                    {editingRecord.concepto && !(data.conceptos || []).some(c => c.concepto === editingRecord.concepto) && (
                      <option value={editingRecord.concepto}>{editingRecord.concepto}</option>
                    )}
                    {(data.conceptos || []).map(c => (
                      <option key={c.concepto} value={c.concepto}>{c.concepto}</option>
                    ))}
                  </select>
                </div>
                <div className="input-group">
                  <label>Es Cuota</label>
                  <input
                    type="text"
                    value={editingRecord.esCuota}
                    onChange={e => setEditingRecord({ ...editingRecord, esCuota: e.target.value })}
                  />
                </div>
              </div>

              <div className="row">
                <div className="input-group">
                  <label>Valor ($)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingRecord.valor}
                    onChange={e => setEditingRecord({ ...editingRecord, valor: e.target.value })}
                    required
                  />
                </div>
                <div className="input-group">
                  <label>Forma de Pago</label>
                  <select
                    value={editingRecord.formaDePago}
                    onChange={e => handleEditFormaPagoChange(e.target.value)}
                  >
                    {editingRecord.formaDePago && !["Efectivo", "Tarjeta", "Transferencia", "Pagala", "PayWay", "Especies"].includes(editingRecord.formaDePago) && (
                      <option value={editingRecord.formaDePago}>{editingRecord.formaDePago}</option>
                    )}
                    <option>Efectivo</option>
                    <option>Tarjeta</option>
                    <option>Transferencia</option>
                    <option>Pagala</option>
                    <option>PayWay</option>
                    <option>Especies</option>
                  </select>
                </div>
              </div>

              <div className="row">
                <div className="input-group">
                  <label>Saldo</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingRecord.saldo}
                    onChange={e => setEditingRecord({ ...editingRecord, saldo: e.target.value })}
                  />
                </div>
                <div className="input-group">
                  <label>Código Interno</label>
                  <input
                    type="text"
                    value={editingRecord.codigo}
                    onChange={e => setEditingRecord({ ...editingRecord, codigo: e.target.value })}
                  />
                </div>
              </div>

              <div className="input-group">
                <label>Observaciones</label>
                <textarea
                  rows="2"
                  value={editingRecord.observaciones}
                  onChange={e => setEditingRecord({ ...editingRecord, observaciones: e.target.value })}
                ></textarea>
              </div>

              <div className="edit-modal-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingRecord(null)}
                  disabled={editSaving}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={editSaving}>
                  {editSaving ? <div className="loader" style={{ width: 18, height: 18, borderTopColor: '#fff' }}></div> : "Guardar Cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
