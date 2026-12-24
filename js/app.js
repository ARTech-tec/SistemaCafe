let allPurchases = [];
    let filteredPurchases = [];
    const COFFEE_TYPES = [
        'Maduro',
        'Verde',
        'Seco',
        'Pergamino',
        'Oro',
        'Cereza'
    ];
    let allClients = [];
    let currentPrices = {}; 
    let selectedPurchase = null;
    let selectedPurchaseEdit = null;
    let currentWeekStartInline = null;
    let currentUser = null;
    let currentRole = null;
    let currentPaymentData = [];
    let coffeeTypeChart = null;

    document.addEventListener('DOMContentLoaded', function() {
      initTheme();
      loadData();
      setTodayDate();
      loadYearOptions();
            
      const localDate = getServerDate();
      if (document.getElementById('reportDailyDate')) {
        document.getElementById('reportDailyDate').value = localDate;
      }
      if (document.getElementById('reportPaymentsDate')) {
        document.getElementById('reportPaymentsDate').value = localDate;
      }
      if (document.getElementById('reportMovementsDate')) {
        document.getElementById('reportMovementsDate').value = localDate;
      }
      
      loadCurrentWeekInline();
      switchReportTab('daily');

      const loginForm = document.getElementById('loginForm');
      if (loginForm) {
        loginForm.addEventListener('submit', function(e) {
          e.preventDefault();
          performLogin();
        });
      }
      firebase.auth().onAuthStateChanged(async (user) => {
        if (user) {
          const username = user.email.replace('@sistemacafe.local', '');
          try {
            const querySnapshot = await db
              .collection('Usuarios')
              .where('Usuario', '==', username)
              .get();

            if (!querySnapshot.empty) {
              const userData = querySnapshot.docs[0].data();
              currentUser = userData.Usuario;
              currentRole = userData.Rol || 'Comprador';
              applyRoleRestrictions();
            }
            if (!querySnapshot.empty) {
              const userData = querySnapshot.docs[0].data();
              currentUser = userData.Usuario;
              currentRole = userData.Rol || 'Comprador';
              applyRoleRestrictions();
            } else {
              alert('⛔ Este usuario ya no tiene acceso al sistema.');
              logout();
              return;
            }

            document.getElementById('loginView').classList.add('hidden');
            document.getElementById('appView').classList.remove('hidden');
            loadData();
          } catch (error) {
            console.error(error);
          }
        }
      });
    });

    function performLogin() {
      const user = document.getElementById('loginUser').value.trim();
      const pass = document.getElementById('loginPass').value.trim();
      const errDiv = document.getElementById('loginError');

      if (!user || !pass) {
        errDiv.textContent = 'Ingrese usuario y contraseña';
        errDiv.classList.remove('hidden');
        return;
      }

      const email = user + '@sistemacafe.local';

      firebase.auth()
        .signInWithEmailAndPassword(email, pass)
        .then(() => {
          return db.collection('Usuarios')
            .where('Usuario', '==', user)
            .get();
        })
        .then((querySnapshot) => {
          if (querySnapshot.empty) {
            throw new Error('Usuario no encontrado');
          }

          let userData = null;
          querySnapshot.forEach((doc) => {
            userData = doc.data();
          });

          currentUser = userData.Usuario;
          currentRole = userData.Rol || 'Comprador';

          errDiv.classList.add('hidden');
          document.getElementById('loginView').classList.add('hidden');
          document.getElementById('appView').classList.remove('hidden');

          applyRoleRestrictions();

          inicializarPrecios().then(() => {
            loadData();
          });
        })
        .catch((error) => {
          console.error(error);
          errDiv.textContent = 'Usuario o contraseña incorrectos';
          errDiv.classList.remove('hidden');
        });
    }

    function applyRoleRestrictions() {
      const isSuperAdmin = currentRole === 'SuperAdmin';

      // Mostrar u ocultar todo lo marcado como solo SuperAdmin
      document.querySelectorAll('.superadmin-only').forEach(el => {
        if (isSuperAdmin) {
          el.classList.remove('hidden');
        } else {
          el.classList.add('hidden');
        }
      });

      const btnUsuarios = document.getElementById('btnUsuarios');
      if (btnUsuarios) {
        btnUsuarios.style.display = isSuperAdmin ? 'inline-block' : 'none';
      }

      if (currentRole === 'Comprador') {
        const btnPrecios = document.querySelector('button[onclick*="togglePriceManager"]');
        if (btnPrecios) btnPrecios.style.display = 'none';
        const btnReportes = document.querySelector('button[onclick*="toggleReports"]');
        if (btnReportes) btnReportes.style.display = 'none';
        const statsPanel = document.querySelector('.stats');
        if (statsPanel) statsPanel.style.display = 'none';
      }
    }

    function logout() {
      firebase.auth().signOut();
      currentUser = null;
      currentRole = null;
      document.getElementById('loginUser').value = '';
      document.getElementById('loginPass').value = '';
      document.getElementById('appView').classList.add('hidden');
      document.getElementById('loginView').classList.remove('hidden');
    }
    
    function getServerDate() {
      const d = new Date();
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    }

    function registrarAuditoria(accion, documento, detalle) {
      db.collection('Auditoria').add({
        fecha: getServerDate(),
        hora: new Date().toLocaleTimeString(),
        usuario: currentUser || 'Sistema',
        accion: accion,
        documento: documento,
        detalle: detalle,
        timestamp: firebase.firestore.FieldValue.serverTimestamp()
      }).catch(error => {
        console.error('Error auditoría:', error);
      });
    }

    async function validarCajaAbierta() {
      const hoy = getServerDate();
      const snapshot = await db
        .collection('CajaChica')
        .where('fecha', '==', hoy)
        .get();
      let abierta = false;
      snapshot.forEach(doc => {
        const data = doc.data();
        if (data.estado === 'ABIERTA') {
          abierta = true;
        }
      });
      return abierta;
    }

    function formatDateForDisplay(dateStr) {
      if (!dateStr) return '';
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return parts[2] + '/' + parts[1] + '/' + parts[0];
      }
      return dateStr;
    }

    function setTodayDate() {
      const localDate = getServerDate();
      if (document.getElementById('purchaseDate')) {
        document.getElementById('purchaseDate').value = localDate;
      }
      if (document.getElementById('reportDailyDate')) {
        document.getElementById('reportDailyDate').value = localDate;
      }
    }

    function renderPurchases() {
      const tbody = document.getElementById('purchasesTable');
      if (!tbody) return;
      
      if (filteredPurchases.length === 0) {
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center; color:var(--text-secondary);">No hay compras registradas</td></tr>';
        return;
      }

      let html = '';
      filteredPurchases.forEach(p => {
        const badgeClass = p.paid ? 'badge-success' : 'badge-danger';
        const badgeText = p.paid ? 'Pagado' : 'Pendiente';
        
        let actionButtons = '';
        if (currentRole === 'SuperAdmin' && !p.paid) {
          actionButtons += `<button class="btn btn-warning" style="padding:5px 10px; font-size:11px; margin-right:5px;" onclick="openEditPurchase('${p.id}')">✏️ Editar</button>`;
        }
        if (!p.paid) {
          actionButtons += `<button class="btn btn-primary" style="padding:5px 10px; font-size:11px; margin-right:5px;" onclick="openPaymentModal('${p.id}')">💵 Pagar</button>`;
        }
        if (currentRole === 'SuperAdmin' && p.paid) {
          actionButtons += `<button class="btn btn-warning" style="padding:5px 10px; font-size:11px; margin-right:5px;" onclick="openVoidPaymentModal('${p.id}')">↩️ Anular Pago</button>`;
        }
        actionButtons += `<button class="btn btn-secondary" style="padding:5px 10px; font-size:11px;" onclick="printReceipt('${p.receiptNumber}')">🖨️ Recibo</button>`;

        html += `
          <tr>
            <td class="mono" style="font-weight:bold; color:var(--accent-agro);">${p.receiptNumber}</td>
            <td><strong>${p.clientName}</strong></td>
            <td>${p.coffeeType}</td>
            <td class="mono">${p.quantityDisplay}</td>
            <td class="mono">${p.pricePerQuintalDisplay}</td>
            <td class="mono"><span class="benefit-price">${p.benefitPriceDisplay}</span></td>
            <td class="mono" style="font-weight:bold;">${p.totalDisplay}</td>
            <td class="mono"><span class="${p.profit >= 0 ? 'profit-positive' : 'profit-negative'}" style="font-weight:bold;">${p.profitDisplay}</span></td>
            <td><span class="badge ${badgeClass}">${badgeText}</span></td>
            <td class="mono">${p.dateDisplay}</td>
            <td class="mono">${p.paymentDateDisplay || '-'}</td>
            <td style="white-space:nowrap;">${actionButtons}</td>
          </tr>
        `;
      });
      tbody.innerHTML = html;
    }
    
    function updateStats() {
      const totalPurchases = allPurchases.length;
      const pendingPurchases = allPurchases.filter(p => !p.paid);
      let totalPaidAmount = 0;

      allPurchases.forEach(p => {
        if (p.paid) {
          totalPaidAmount += (p.total || 0);
        }
      });

      const totalPurchasesEl = document.getElementById('totalPurchases');
      const pendingCountEl = document.getElementById('pendingCount');
      const totalPaidEl = document.getElementById('totalPaid');

      if (totalPurchasesEl) totalPurchasesEl.textContent = totalPurchases;
      if (pendingCountEl) pendingCountEl.textContent = pendingPurchases.length;
      if (totalPaidEl) totalPaidEl.textContent = 'Q' + totalPaidAmount.toFixed(2);

      const batchBtn = document.getElementById('batchPaymentBtn');
      if (batchBtn && pendingPurchases.length > 0) {
        const batchCount = document.getElementById('batchCount');
        if (batchCount) batchCount.textContent = pendingPurchases.length;
        batchBtn.classList.remove('hidden');
      } else if (batchBtn) {
        batchBtn.classList.add('hidden');
      }
    }

    function loadData() {
      db.collection('Compras').get().then((querySnapshot) => {
        allPurchases = [];
        querySnapshot.forEach((doc) => {
          let data = doc.data();
          allPurchases.push({
            rowIdx: doc.id,
            id: doc.id,
            receiptNumber: data.receiptNumber || '',
            clientName: data.clientName || '',
            date: data.date || '',
            coffeeType: data.coffeeType || '',
            quantity: parseFloat(data.quantity) || 0,
            unit: data.unit || 'quintales',
            pricePerQuintal: parseFloat(data.pricePerQuintal) || 0,
            benefitPrice: parseFloat(data.benefitPrice) || 0,
            total: parseFloat(data.total) || 0,
            profit: parseFloat(data.profit) || 0,
            paid: data.paid === true || data.paid === 'TRUE',
            paymentDate: data.paymentDate || '',
            comment: data.comment || '',
            user: data.user || '',
            paymentMethod: data.paymentMethod || 'Efectivo',
            
            dateDisplay: formatDateForDisplay(data.date),
            paymentDateDisplay: data.paymentDate ? formatDateForDisplay(data.paymentDate) : '',
            quantityDisplay: (parseFloat(data.quantity) || 0) + ' ' + (data.unit || 'quintales'),
            pricePerQuintalDisplay: data.pricePerQuintal ? 'Q' + parseFloat(data.pricePerQuintal).toFixed(2) : '-',
            benefitPriceDisplay: data.benefitPrice ? 'Q' + parseFloat(data.benefitPrice).toFixed(2) : '-',
            totalDisplay: data.total ? 'Q' + parseFloat(data.total).toFixed(2) : '-',
            profitDisplay: data.profit !== undefined ? 'Q' + parseFloat(data.profit).toFixed(2) : '-'
          });
        });
        
        const clientsSet = new Set();
        allPurchases.forEach(p => {
          if (p.clientName) clientsSet.add(p.clientName.trim());
        });
        allClients = Array.from(clientsSet).sort();
        updateClientSelects();

        updateStats();
        filterPurchases();
      }).catch((error) => {
        console.error('Error al cargar compras desde Firestore:', error);
      });

      getCurrentPrices();
    }

    function getCurrentPrices() {
      db.collection('Precios').get().then((querySnapshot) => {
        currentPrices = {};
        querySnapshot.forEach((doc) => {
          let data = doc.data();
          let type = data.Tipo || doc.id;
          currentPrices[type] = {
            purchasePrice: parseFloat(data.PrecioCompra) || 0,
            benefitPrice: parseFloat(data.PrecioBeneficio) || 0
          };
        });
        renderPriceManager();
      });
    }

    async function inicializarPrecios() {
      const batch = db.batch();
      let cambios = false;
      for (const tipo of COFFEE_TYPES) {
        const docRef = db.collection('Precios').doc(tipo);
        const doc = await docRef.get();
        if (!doc.exists) {
          cambios = true;
          batch.set(docRef, {
            Tipo: tipo,
            PrecioCompra: 0,
            PrecioBeneficio: 0
          });
        }
      }
      if (cambios) {
        await batch.commit();
        console.log('✅ Precios inicializados');
      }
    }

    function updateClientSelects() {
      const clientsList = document.getElementById('clientsList');
      const filterClient = document.getElementById('filterClient');
      const weeklyClient = document.getElementById('reportWeeklyClient');
      const monthlyClient = document.getElementById('reportMonthlyClient');
      if (!clientsList || !filterClient) return;
      
      clientsList.innerHTML = '';
      filterClient.innerHTML = '<option value="">Todos los clientes</option>';
      if (weeklyClient) weeklyClient.innerHTML = '<option value="">Todos los clientes</option>';
      if (monthlyClient) monthlyClient.innerHTML = '<option value="">Todos los clientes</option>';

      allClients.forEach(client => {
        const option = document.createElement('option');
        option.value = client;
        clientsList.appendChild(option);

        [filterClient, weeklyClient, monthlyClient].forEach(sel => {
          if (!sel) return;
          const opt = document.createElement('option');
          opt.value = client;
          opt.textContent = client;
          sel.appendChild(opt);
        });
      });
    }

    function renderPriceManager() {
      const grid = document.getElementById('priceGrid');
      if (!grid) return;
      grid.innerHTML = '';
      
      COFFEE_TYPES.forEach(type => {
        const purchasePrice = currentPrices[type] ? currentPrices[type].purchasePrice || 0 : 0;
        const benefitPrice = currentPrices[type] ? currentPrices[type].benefitPrice || 0 : 0;
        
        const div = document.createElement('div');
        div.className = 'summary-box';
        div.style.marginTop = '0';
        div.innerHTML = `
          <label style="color: var(--accent-agro); font-size: 14px; margin-bottom: 10px; display: block;">${type}</label>
          <div style="display: flex; gap: 10px;">
            <div style="flex: 1;">
              <label style="font-size: 11px;">Compra (Q)</label>
              <input type="number" step="0.01" value="${purchasePrice.toFixed(2)}" data-type="${type}" data-price-type="purchase" class="price-input" style="width: 100%;">
            </div>
            <div style="flex: 1;">
              <label style="font-size: 11px;">Beneficio (Q)</label>
              <input type="number" step="0.01" value="${benefitPrice.toFixed(2)}" data-type="${type}" data-price-type="benefit" class="price-input" style="width: 100%;">
            </div>
          </div>
        `;
        grid.appendChild(div);
      });
    }

    function savePrices() {
      const pricesToUpdate = [];
      const coffeeTypes = Object.keys(currentPrices);
      let hasError = false;

      coffeeTypes.forEach(type => {
        const purchaseInput = document.querySelector(`.price-input[data-type="${type}"][data-price-type="purchase"]`);
        const benefitInput = document.querySelector(`.price-input[data-type="${type}"][data-price-type="benefit"]`);

        const purchasePrice = parseFloat(purchaseInput.value);
        const benefitPrice = parseFloat(benefitInput.value);

        if (isNaN(purchasePrice) || purchasePrice < 0 || isNaN(benefitPrice) || benefitPrice < 0) {
          hasError = true;
          return;
        }

        pricesToUpdate.push({ type, purchasePrice, benefitPrice });
      });

      if (hasError) {
        alert('Error: Por favor ingrese precios válidos.');
        return;
      }

      let batch = db.batch();
      pricesToUpdate.forEach(item => {
        let ref = db.collection('Precios').doc(item.type);
        batch.set(ref, {
          Tipo: item.type,
          PrecioCompra: item.purchasePrice,
          PrecioBeneficio: item.benefitPrice
        }, { merge: true });
      });

      batch.commit().then(() => {
        pricesToUpdate.forEach(item => {
          registrarAuditoria(
            'Actualización de precios',
            item.type,
            `Compra: Q${item.purchasePrice} | Beneficio: Q${item.benefitPrice}`
          );
        });
        alert('✅ Precios actualizados exitosamente');
        getCurrentPrices();
        togglePriceManager();
      });
    }

    function showMainView(show) {
      const mainView = document.getElementById('mainTableView');
      if (show) {
        mainView.classList.remove('hidden');
      } else {
        mainView.classList.add('hidden');
      }
    }

    function togglePriceManager() {
      const pm = document.getElementById('priceManager');
      const rep = document.getElementById('reportsSection');
      const form = document.getElementById('purchaseForm');
      rep.classList.add('hidden');
      form.classList.add('hidden');
      pm.classList.toggle('hidden');
      showMainView(pm.classList.contains('hidden'));
      const usersPanel = document.getElementById('usersPanel');
      if (usersPanel) usersPanel.classList.add('hidden');   
    }

    function toggleForm() {
      const form = document.getElementById('purchaseForm');
      const pm = document.getElementById('priceManager');
      const rep = document.getElementById('reportsSection');
      pm.classList.add('hidden');
      rep.classList.add('hidden');
      form.classList.toggle('hidden');
      showMainView(form.classList.contains('hidden'));
      const usersPanel = document.getElementById('usersPanel');
      if (usersPanel) usersPanel.classList.add('hidden');
    }

    function toggleReports() {
      const rep = document.getElementById('reportsSection');
      const pm = document.getElementById('priceManager');
      const form = document.getElementById('purchaseForm');
      pm.classList.add('hidden');
      form.classList.add('hidden');
      rep.classList.toggle('hidden');
      if (rep.classList.contains('hidden')) {
        document.querySelectorAll('.report-tab').forEach(tab => tab.classList.add('hidden'));
      }
      showMainView(rep.classList.contains('hidden'));
      const usersPanel = document.getElementById('usersPanel');
      if (usersPanel) usersPanel.classList.add('hidden');
    }

    function switchReportTab(tabName) {
      document.querySelectorAll('.report-tab').forEach(tab => tab.classList.add('hidden'));
      
      const tabButtons = [
        'btnReportDaily', 'btnReportWeekly', 'btnReportMonthly',
        'btnReportClientMonth', 'btnReportPayments', 'btnReportExpenses',
        'btnReportMovements', 'btnReportAudit', 'btnReportDashboard'
      ];
      tabButtons.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.className = 'btn btn-secondary';
      });

      if (tabName === 'daily') {
        document.getElementById('btnReportDaily').className = 'btn btn-primary';
        loadDailyReportInline();
      } else if (tabName === 'weekly') {
        document.getElementById('btnReportWeekly').className = 'btn btn-primary';
        loadWeeklyReportInline();
      } else if (tabName === 'monthly') {
        document.getElementById('btnReportMonthly').className = 'btn btn-primary';
        loadMonthlyReportInline();
      } else if (tabName === 'payments') {
        document.getElementById('btnReportPayments').className = 'btn btn-primary';
        loadPaymentsReportInline();
      } else if (tabName === 'expenses') {
        document.getElementById('btnReportExpenses').className = 'btn btn-primary';
        loadExpenseReportInline();
      } else if (tabName === 'movements') {
        document.getElementById('btnReportMovements').className = 'btn btn-primary';
        loadMovementsReportInline();
      } else if (tabName === 'audit') {
        document.getElementById('btnReportAudit').className = 'btn btn-primary';
        loadAuditReport();
      } else if (tabName === 'dashboard') {
        document.getElementById('btnReportDashboard').className = 'btn btn-primary';
        loadDashboard();
      } else if (tabName === 'clientmonth') {
        document.getElementById('btnReportClientMonth').className = 'btn btn-primary';
        initClientMonthReport();
      }   
      
      const targetTab = document.getElementById('report' + tabName.charAt(0).toUpperCase() + tabName.slice(1));
      if(targetTab) targetTab.classList.remove('hidden');
    }

    function openCashModal() {
      document.getElementById('cashModal').style.display = 'block';
      loadCashStatus();
    }

    function closeCashModalElement() {
      document.getElementById('cashModal').style.display = 'none';
    }

    function loadCashStatus() {
      const container = document.getElementById('cashModalBody');
      container.innerHTML = '<div class="loading">Consultando estado de caja...</div>';
      const today = getServerDate();

      db.collection('CajaChica').where('fecha', '==', today).get().then((querySnapshot) => {
        let cajaDoc = null;
        let cajaId = null;
        querySnapshot.forEach(doc => {
          cajaId = doc.id;
          cajaDoc = doc.data();
        });

        const isOpen = cajaDoc && cajaDoc.estado === 'ABIERTA';
        const openingAmount = cajaDoc ? parseFloat(cajaDoc.apertura) || 0 : 0;

        db.collection('Compras').where('paid', '==', true).get().then(purchasesSnap => {
          let totalPayments = 0;
          purchasesSnap.forEach(doc => {
            const p = doc.data();
            if (p.paymentDate === today && (!p.paymentMethod || p.paymentMethod === 'Efectivo')) {
              totalPayments += parseFloat(p.total) || 0;
            }
          });

          db.collection('Gastos').where('fecha', '==', today).get().then(expensesSnap => {
            let totalExpenses = 0;
            expensesSnap.forEach(doc => {
              const g = doc.data();
              // Compatibilidad: gastos antiguos sin metodoPago se cuentan como Efectivo
              if (!g.metodoPago || g.metodoPago === 'Efectivo') {
                totalExpenses += parseFloat(g.monto) || 0;
              }
            });

            db.collection('MovimientosCaja').where('fecha', '==', today).get().then(movSnap => {
              let totalInjections = 0;
              movSnap.forEach(doc => {
                totalInjections += parseFloat(doc.data().monto) || 0;
              });

              const expectedCash = openingAmount + totalInjections - totalPayments - totalExpenses;

              if (!isOpen) {
                container.innerHTML = `
                  <div class="alert alert-info">La caja del día de hoy aún no ha sido aperturada.</div>
                  <div class="form-group">
                    <label>Efectivo Inicial en Caja (Q):</label>
                    <input type="number" id="openingCashAmount" step="0.01" placeholder="0.00" style="width:100%; margin-top:5px;">
                  </div>
                  <button class="btn btn-primary" style="width:100%; margin-top:15px;" onclick="submitOpenCash()">🔓 Abrir Caja</button>
                `;
              } else {
                container.innerHTML = `
                  <div class="summary-box" style="margin-bottom: 16px; line-height: 1.8;">
                    <p><strong>Estado:</strong> <span class="badge badge-success">● Caja Abierta</span></p>
                    <p><strong>Efectivo de Apertura:</strong> <span class="mono">Q${openingAmount.toFixed(2)}</span></p>
                    <p style="color: var(--accent-cyan);"><strong>(+) Ingresos de Efectivo:</strong> <span class="mono">Q${totalInjections.toFixed(2)}</span></p>
                    <p style="color: var(--accent-amber);"><strong>(-) Pagos de Compras:</strong> <span class="mono">Q${totalPayments.toFixed(2)}</span></p>
                    <p style="color: var(--accent-danger);"><strong>(-) Total de Gastos:</strong> <span class="mono">Q${totalExpenses.toFixed(2)}</span></p>
                    <hr style="margin: 12px 0; border:0; border-top:1px solid var(--border-subtle);">
                    <p style="font-size: 16px; font-weight: bold; color: var(--accent-agro);">Efectivo Esperado en Caja: <span class="mono">Q${expectedCash.toFixed(2)}</span></p>
                  </div>
                  <div class="form-group">
                    <label>Efectivo Real Contado al Cierre (Q):</label>
                    <input type="number" id="closingCashAmount" step="0.01" placeholder="0.00" style="width:100%; margin-top:5px;">
                  </div>
                  <button class="btn btn-primary" style="width:100%; margin-top:15px;" onclick="submitCloseCash('${cajaId}', ${expectedCash})">🔒 Realizar Cierre Diario</button>
                `;
              }
            });
          });
        });
      });
    }

    function submitOpenCash() {
      const amount = parseFloat(document.getElementById('openingCashAmount').value);
      if (isNaN(amount) || amount < 0) {
        alert('Por favor ingrese un monto inicial válido.');
        return;
      }
      db.collection('CajaChica').add({
        fecha: getServerDate(),
        apertura: amount,
        estado: 'ABIERTA',
        usuario: currentUser || 'Admin'
      }).then(() => {
        registrarAuditoria('Caja abierta', 'CajaChica', `Apertura Q${amount}`);
        alert('✅ Caja chica aperturada exitosamente.');
        loadCashStatus();
      });
    }

    function submitCloseCash(cajaId, expectedCash) {
      const realCash = parseFloat(document.getElementById('closingCashAmount').value);
      if (isNaN(realCash) || realCash < 0) {
        alert('Por favor ingrese el efectivo real contado.');
        return;
      }
      db.collection('CajaChica').doc(cajaId).update({
        efectivoEsperado: expectedCash,
        efectivoReal: realCash,
        estado: 'CERRADA'
      }).then(() => {
        registrarAuditoria('Caja cerrada', 'CajaChica', `Esperado Q${expectedCash.toFixed(2)} | Real Q${realCash.toFixed(2)}`);
        alert('✅ Caja cerrada correctamente.');
        closeCashModalElement();
      });
    }

    function openCashInjectionModal() {
      document.getElementById('injectionAmount').value = '';
      document.getElementById('injectionDesc').value = '';
      document.getElementById('cashInjectionModal').style.display = 'block';
    }

    function closeCashInjectionModalElement() {
      document.getElementById('cashInjectionModal').style.display = 'none';
    }

    async function submitCashInjection() {
      const cajaAbierta = await validarCajaAbierta();
      if (!cajaAbierta) {
        alert('❌ No se puede registrar un ingreso de efectivo. La caja chica no está abierta.');
        return;
      }
      const amount = parseFloat(document.getElementById('injectionAmount').value);
      const description = document.getElementById('injectionDesc').value;
      if (isNaN(amount) || amount <= 0) {
        alert('Por favor ingrese un monto válido.');
        return;
      }
      db.collection('MovimientosCaja').add({
        fecha: getServerDate(),
        tipo: 'Ingreso de Efectivo',
        monto: amount,
        descripcion: description,
        usuario: currentUser || 'Admin'
      }).then(() => {
        registrarAuditoria('Ingreso de efectivo', 'Caja', `Q${amount} - ${description}`);
        alert('✅ Ingreso de efectivo registrado.');
        closeCashInjectionModalElement();
        loadData();
      });
    }

    function openExpenseModal() {
      document.getElementById('expenseAmount').value = '';
      document.getElementById('expenseDesc').value = '';
      document.getElementById('expenseModal').style.display = 'block';
    }

    function closeExpenseModalElement() {
      document.getElementById('expenseModal').style.display = 'none';
    }

    async function submitExpense() {
      const rubro = document.getElementById('expenseCategory').value;
      const amount = parseFloat(document.getElementById('expenseAmount').value);
      const description = document.getElementById('expenseDesc').value;
      const paymentMethod = document.getElementById('expensePaymentMethod')?.value || 'Efectivo';

      if (isNaN(amount) || amount <= 0) {
        alert('Por favor ingrese un monto válido.');
        return;
      }

      runWithLock('submitExpense', 'btnSubmitExpense', async () => {
        // Solo exige caja abierta si el gasto sale en Efectivo
        if (paymentMethod === 'Efectivo') {
          const cajaAbierta = await validarCajaAbierta();
          if (!cajaAbierta) {
            alert('❌ No se puede registrar un gasto en Efectivo. La caja chica no está abierta.');
            return;
          }
        }

        await db.collection('Gastos').add({
          fecha: getServerDate(),
          rubro: rubro,
          monto: amount,
          descripcion: description,
          metodoPago: paymentMethod,
          usuario: currentUser || 'Admin'
        });

        registrarAuditoria('Gasto registrado', rubro, `Q${amount.toFixed(2)} (${paymentMethod}) - ${description}`);
        alert(`✅ Gasto registrado (${paymentMethod}).`);
        closeExpenseModalElement();
      });
    }
    function loadDailyReportInline() {
      const date = document.getElementById('reportDailyDate').value;
      const results = document.getElementById('reportDailyResults');
      if (!date || !results) return;

      let purchases = [];
      let totalAmount = 0;
      let totalQty = 0;
      let totalProfit = 0;
      let coffeeSummary = {};

      // Lee directo desde allPurchases en memoria (0 lecturas a Firestore)
      allPurchases.forEach(p => {
        if (p.date === date) {
          totalQty += parseFloat(p.quantity) || 0;
          const tipo = p.coffeeType || 'Sin Tipo';
          if (!coffeeSummary[tipo]) {
            coffeeSummary[tipo] = { quintales: 0, pagado: 0, pendiente: 0 };
          }
          coffeeSummary[tipo].quintales += parseFloat(p.quantity) || 0;
          if (p.paid) {
            coffeeSummary[tipo].pagado += parseFloat(p.total) || 0;
            totalAmount += parseFloat(p.total) || 0;
            totalProfit += parseFloat(p.profit) || 0;
          } else {
            coffeeSummary[tipo].pendiente += parseFloat(p.total) || 0;
          }
          purchases.push(p);
        }
      });

      if (purchases.length === 0) {
        results.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay compras en esta fecha.</p>';
        return;
      }

      let coffeeTotalsHtml = `
        <div class="summary-box" style="margin:15px 0;">
          <h4 style="margin-bottom:12px;">☕ Resumen por Variedad de Café</h4>
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Tipo</th>
                  <th>Quintales</th>
                  <th>Pagado</th>
                  <th>Pendiente</th>
                </tr>
              </thead>
              <tbody>
      `;
      let totalCoffeeQty = 0;
      let totalCoffeePaid = 0;
      let totalCoffeePending = 0;
      Object.keys(coffeeSummary).forEach(tipo => {
        totalCoffeeQty += coffeeSummary[tipo].quintales;
        totalCoffeePaid += coffeeSummary[tipo].pagado;
        totalCoffeePending += coffeeSummary[tipo].pendiente;
        coffeeTotalsHtml += `
          <tr>
            <td>${tipo}</td>
            <td class="mono">${coffeeSummary[tipo].quintales.toFixed(2)} qq</td>
            <td class="mono profit-positive" style="font-weight:bold;">Q${coffeeSummary[tipo].pagado.toFixed(2)}</td>
            <td class="mono" style="color:var(--accent-amber); font-weight:bold;">Q${coffeeSummary[tipo].pendiente.toFixed(2)}</td>
          </tr>
        `;
      });
      coffeeTotalsHtml += `
          <tr style="font-weight:bold; background:var(--bg-elevated);">
            <td>TOTAL</td>
            <td class="mono">${totalCoffeeQty.toFixed(2)} qq</td>
            <td class="mono profit-positive">Q${totalCoffeePaid.toFixed(2)}</td>
            <td class="mono" style="color:var(--accent-amber);">Q${totalCoffeePending.toFixed(2)}</td>
          </tr>
              </tbody>
            </table>
          </div>
        </div>
      `;

      let html = `
        <div class="stats" style="margin:15px 0;">
          <div class="stat-card amber">
            <div class="stat-label">Quintales Día</div>
            <div class="stat-value amber">${totalQty.toFixed(2)} qq</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Pagado</div>
            <div class="stat-value agro">Q${totalAmount.toFixed(2)}</div>
          </div>
          ${currentRole === 'SuperAdmin' ? `
            <div class="stat-card cyan">
              <div class="stat-label">Ganancia</div>
              <div class="stat-value cyan">Q${totalProfit.toFixed(2)}</div>
            </div>
          ` : ''}
        </div>
        ${coffeeTotalsHtml}
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Recibo</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Total</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
      `;
      purchases.forEach(p => {
        html += `
          <tr>
            <td class="mono">${p.receiptNumber}</td>
            <td><b>${p.clientName}</b></td>
            <td>${p.coffeeType}</td>
            <td class="mono">${p.quantityDisplay}</td>
            <td class="mono"><b>${p.totalDisplay}</b></td>
            <td>
              <span class="badge ${p.paid ? 'badge-success' : 'badge-danger'}">
                ${p.paid ? 'Pagado' : 'Pendiente'}
              </span>
            </td>
          </tr>
        `;
      });
      html += `</tbody></table></div>`;
      results.innerHTML = html;
    }

    function loadPaymentsReportInline() {
      const date = document.getElementById('reportPaymentsDate').value;
      const results = document.getElementById('reportPaymentsResults');
      if (!date || !results) return;
      results.innerHTML = '<div class="loading">Cargando pagos...</div>';

      db.collection('Compras').where('paymentDate', '==', date).where('paid', '==', true).get().then(snapshot => {
        currentPaymentData = [];
        snapshot.forEach(doc => {
          let p = doc.data();
          currentPaymentData.push({
            ...p,
            comment: p.comment || '',
            quantityDisplay: (p.quantity || 0) + ' ' + (p.unit || 'quintales'),
            pricePerQuintalDisplay: 'Q' + (p.pricePerQuintal || 0).toFixed(2),
            totalDisplay: 'Q' + (p.total || 0).toFixed(2),
            paymentDateDisplay: formatDateForDisplay(p.paymentDate)
          });
        });
        renderPaymentsReport(currentPaymentData);
      });
    }

    function filterPaymentsReport() {
      const query = document.getElementById('reportPaymentsSearch').value.toLowerCase();
      const filtered = currentPaymentData.filter(p => 
        p.clientName.toLowerCase().includes(query) || 
        p.receiptNumber.toLowerCase().includes(query)
      );
      renderPaymentsReport(filtered);
    }

    function renderPaymentsReport(payments) {
      const results = document.getElementById('reportPaymentsResults');
      if (!results) return;
      if (payments.length === 0) {
        results.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay pagos registrados.</p>';
        return;
      }
      let totalPaidSum = 0;
      let html = `<div class="table-container" style="margin-top:15px;"><table><thead><tr><th>Recibo</th><th>Cliente</th><th>Tipo</th><th>Cantidad</th><th>Precio/qq</th><th>Total</th><th>Comentario</th><th>Fecha</th></tr></thead><tbody>`;
      payments.forEach(p => {
        totalPaidSum += (p.total || 0);
        html += `<tr><td class="mono">${p.receiptNumber}</td><td><b>${p.clientName}</b></td><td>${p.coffeeType}</td><td class="mono">${p.quantityDisplay}</td><td class="mono">${p.pricePerQuintalDisplay}</td><td class="mono profit-positive" style="font-weight:bold;">${p.totalDisplay}</td><td>${p.comment || '-'}</td><td class="mono">${p.paymentDateDisplay}</td></tr>`;
      });
      html += `</tbody></table></div><div class="summary-box"><p style="font-size:16px; font-weight:bold; color:var(--accent-agro);">Total Pagado: <span class="mono">Q${totalPaidSum.toFixed(2)}</span></p></div>`;
      results.innerHTML = html;
    }

    function toggleExpenseReportMode() {
      const mode = document.getElementById('expenseReportMode')?.value || 'monthly';
      const yearCtrl = document.getElementById('expenseMonthlyControlsYear');
      const monthCtrl = document.getElementById('expenseMonthlyControlsMonth');
      const dailyCtrl = document.getElementById('expenseDailyControlsDate');
      const dailyInput = document.getElementById('reportExpenseDailyDate');

      if (mode === 'daily') {
        if (yearCtrl) yearCtrl.classList.add('hidden');
        if (monthCtrl) monthCtrl.classList.add('hidden');
        if (dailyCtrl) dailyCtrl.classList.remove('hidden');
        if (dailyInput && !dailyInput.value) dailyInput.value = getServerDate();
      } else {
        if (yearCtrl) yearCtrl.classList.remove('hidden');
        if (monthCtrl) monthCtrl.classList.remove('hidden');
        if (dailyCtrl) dailyCtrl.classList.add('hidden');
      }

      loadExpenseReportInline();
    }

    function loadExpenseReportInline() {
      const mode = document.getElementById('expenseReportMode')?.value || 'monthly';
      const sortOrder = document.getElementById('expenseSortOrder')?.value || 'desc';
      const results = document.getElementById('reportExpenseResults');
      if (!results) return;

      let query;
      let titleText = '';

      if (mode === 'daily') {
        const selectedDate = document.getElementById('reportExpenseDailyDate')?.value;
        if (!selectedDate) {
          results.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-secondary);">Seleccione una fecha.</p>';
          return;
        }
        query = db.collection('Gastos').where('fecha', '==', selectedDate);
        titleText = `Gastos del Día: ${formatDateForDisplay(selectedDate)}`;
      } else {
        const year = document.getElementById('reportExpenseYear')?.value;
        const month = document.getElementById('reportExpenseMonth')?.value;
        if (!year || !month) return;
        const paddedMonth = String(month).padStart(2, '0');
        const startDate = `${year}-${paddedMonth}-01`;
        const endDate = `${year}-${paddedMonth}-31`;
        const monthNames = [null, 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        query = db.collection('Gastos')
          .where('fecha', '>=', startDate)
          .where('fecha', '<=', endDate);
        titleText = `Gastos: ${monthNames[parseInt(month)]} ${year}`;
      }

      results.innerHTML = '<div class="loading">Cargando gastos...</div>';

      query.get().then(snapshot => {
        let totalExpenses = 0;
        let totalCash = 0;
        let totalTransfer = 0;
        currentExpensesList = [];

        snapshot.forEach(doc => {
          let e = doc.data();
          const monto = parseFloat(e.monto) || 0;
          const metodo = e.metodoPago || 'Efectivo';

          totalExpenses += monto;
          if (metodo === 'Transferencia') {
            totalTransfer += monto;
          } else {
            totalCash += monto;
          }

          currentExpensesList.push({
            id: doc.id,
            rawDate: e.fecha || '',
            date: formatDateForDisplay(e.fecha),
            rubro: e.rubro || 'Varios',
            amount: monto,
            metodoPago: metodo,
            description: e.descripcion || '-',
            usuario: e.usuario || 'Sistema'
          });
        });

        currentExpensesList.sort((a, b) => {
          return sortOrder === 'asc'
            ? a.rawDate.localeCompare(b.rawDate)
            : b.rawDate.localeCompare(a.rawDate);
        });

        if (currentExpensesList.length === 0) {
          results.innerHTML = `<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay gastos registrados para este período.</p>`;
          return;
        }

        const isSuperAdmin = currentRole === 'SuperAdmin';

        let html = `
          <h4 style="margin-bottom:12px;">
            ${titleText}
            (<span class="mono" style="color:var(--accent-danger);">Total: Q${totalExpenses.toFixed(2)}</span>)
          </h4>
          <div class="stats" style="margin-bottom:15px;">
            <div class="stat-card">
              <div class="stat-label">Efectivo (Caja)</div>
              <div class="stat-value amber">Q${totalCash.toFixed(2)}</div>
            </div>
            <div class="stat-card cyan">
              <div class="stat-label">Transferencia</div>
              <div class="stat-value cyan">Q${totalTransfer.toFixed(2)}</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Total Gastos</div>
              <div class="stat-value" style="color:var(--accent-danger);">Q${totalExpenses.toFixed(2)}</div>
            </div>
          </div>
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Rubro</th>
                  <th>Método</th>
                  <th>Monto</th>
                  <th>Descripción</th>
                  ${isSuperAdmin ? '<th>Acciones</th>' : ''}
                </tr>
              </thead>
              <tbody>
        `;

        currentExpensesList.forEach(e => {
          const badgeClass = e.metodoPago === 'Transferencia' ? 'badge-info' : 'badge-warning';
          html += `
            <tr>
              <td class="mono">${e.date}</td>
              <td>${e.rubro}</td>
              <td><span class="badge ${badgeClass}">${e.metodoPago}</span></td>
              <td class="mono profit-negative" style="font-weight:bold;">Q${e.amount.toFixed(2)}</td>
              <td>${e.description}</td>
              ${isSuperAdmin ? `
                <td style="white-space:nowrap;">
                  <button class="btn btn-warning" style="padding:5px 10px; font-size:11px;" onclick="openDeleteExpenseModal('${e.id}')">🗑️ Eliminar</button>
                </td>
              ` : ''}
            </tr>
          `;
        });

        html += `</tbody></table></div>`;
        results.innerHTML = html;
      });
    }
    function loadMovementsReportInline() {
      const date = document.getElementById('reportMovementsDate').value;
      const results = document.getElementById('reportMovementsResults');
      if (!date || !results) return;
      results.innerHTML = '<div class="loading">Cargando...</div>';

      db.collection('MovimientosCaja').where('fecha', '==', date).get().then(snapshot => {
        let movements = [];
        let totalSum = 0;
        snapshot.forEach(doc => {
          let m = doc.data();
          totalSum += parseFloat(m.monto) || 0;
          movements.push({
            date: formatDateForDisplay(m.fecha),
            type: m.tipo,
            amount: parseFloat(m.monto) || 0,
            description: m.descripcion || '-'
          });
        });

        if (movements.length === 0) {
          results.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay movimientos en esta fecha.</p>';
          return;
        }

        let html = `<h4 style="margin-bottom:12px;">Ingresos (<span class="mono" style="color:var(--accent-cyan);">Total: Q${totalSum.toFixed(2)}</span>)</h4><div class="table-container"><table><thead><tr><th>Fecha</th><th>Tipo</th><th>Monto</th><th>Descripción</th></tr></thead><tbody>`;
        movements.forEach(m => {
          html += `<tr><td class="mono">${m.date}</td><td>${m.type}</td><td class="mono" style="color:var(--accent-cyan); font-weight:bold;">Q${m.amount.toFixed(2)}</td><td>${m.description}</td></tr>`;
        });
        html += `</tbody></table></div>`;
        results.innerHTML = html;
      });
    }

    function loadYearOptions() {
      const yearSelect = document.getElementById('reportMonthlyYear');
      const expYearSelect = document.getElementById('reportExpenseYear');
      const currentYear = new Date().getFullYear();
      [yearSelect, expYearSelect].forEach(sel => {
        if (!sel) return;
        sel.innerHTML = '';
        for (let i = currentYear; i >= 2023; i--) {
          const opt = document.createElement('option');
          opt.value = i;
          opt.textContent = i;
          if (i === currentYear) opt.selected = true;
          sel.appendChild(opt);
        }
      });
      const monthSelect = document.getElementById('reportMonthlyMonth');
      if (monthSelect) monthSelect.value = new Date().getMonth() + 1;
      const expMonthSelect = document.getElementById('reportExpenseMonth');
      if (expMonthSelect) expMonthSelect.value = new Date().getMonth() + 1;
    }

    function filterPurchases() {
      const filterEl = document.getElementById('filterClient');
      const searchEl = document.getElementById('searchTerm');
      const sortEl = document.getElementById('mainSortDate');

      const filterClient = filterEl ? filterEl.value : '';
      const searchTerm = searchEl ? searchEl.value.toLowerCase() : '';
      const sortOrder = sortEl ? sortEl.value : 'desc';

      filteredPurchases = allPurchases.filter(p => {
        const matchesClient = !filterClient || p.clientName === filterClient;
        const matchesSearch = !searchTerm || 
          (p.clientName || '').toLowerCase().includes(searchTerm) || 
          (p.receiptNumber || '').toLowerCase().includes(searchTerm);
        return matchesClient && matchesSearch;
      });

      filteredPurchases.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return sortOrder === 'asc'
          ? dateA.localeCompare(dateB)
          : dateB.localeCompare(dateA);
      });

      renderPurchases();
    }

    function savePurchase() {
      const clientName = document.getElementById('clientName').value.trim();
      const purchaseDate = document.getElementById('purchaseDate').value;
      const coffeeType = document.getElementById('coffeeType').value;
      const quantity = parseFloat(document.getElementById('quantity').value);
      const unit = document.getElementById('unit').value;

      if (!clientName || !purchaseDate || isNaN(quantity) || quantity <= 0) {
        alert('Complete todos los campos correctamente.');
        return;
      }

      const receiptNumber = 'RCP-' + Math.floor(100000000 + Math.random() * 900000000);
      
      db.collection('Compras').add({
        receiptNumber, clientName, date: purchaseDate, coffeeType, quantity, unit: unit || 'quintales',
        pricePerQuintal: 0, benefitPrice: 0, total: 0, profit: 0, paid: false, paymentDate: '', comment: '', user: currentUser || 'Admin', paymentMethod: 'Efectivo'
      }).then(() => {
        registrarAuditoria('Compra registrada', receiptNumber, `${clientName} - ${coffeeType} - ${quantity} ${unit}`);
        document.getElementById('confReceiptNumber').textContent = receiptNumber;
        document.getElementById('printConfirmModal').style.display = 'block';
        toggleForm();
        loadData();
      });
    }

    function closePrintConfirmModal() {
      document.getElementById('printConfirmModal').style.display = 'none';
    }

    function printConfirmedReceipt() {
      const recNum = document.getElementById('confReceiptNumber').textContent;
      closePrintConfirmModal();
      printReceipt(recNum);
    }

    async function openPaymentModal(purchaseId) {
      const cajaAbierta = await validarCajaAbierta();
      if (!cajaAbierta) {
        alert('❌ Debe abrir la caja antes de realizar pagos.');
        return;
      }
      selectedPurchase = allPurchases.find(p => p.id === purchaseId);
      if (!selectedPurchase) return;
      const pPrice = currentPrices[selectedPurchase.coffeeType] ? currentPrices[selectedPurchase.coffeeType].purchasePrice : 0;
      document.getElementById('paymentDetails').innerHTML = `<p><strong>Recibo:</strong> <span class="mono" style="color:var(--accent-agro);">${selectedPurchase.receiptNumber}</span></p><p><strong>Cliente:</strong> ${selectedPurchase.clientName}</p>`;
      document.getElementById('paymentPrice').value = pPrice;
      document.getElementById('paymentComment').value = '';
      calculatePaymentTotal();
      document.getElementById('paymentModal').style.display = 'block';
    }

    function closePaymentModal() {
      document.getElementById('paymentModal').style.display = 'none';
      selectedPurchase = null;
    }

    function calculatePaymentTotal() {
      if (!selectedPurchase) return;
      const price = parseFloat(document.getElementById('paymentPrice').value) || 0;
      const total = price * selectedPurchase.quantity;
      document.getElementById('totalAmount').textContent = 'Q' + total.toFixed(2);
      document.getElementById('paymentTotal').classList.remove('hidden');
    }

    let isProcessingPayment = false;

    async function confirmPayment() {
      if (isProcessingPayment) return; // Bloqueo lógico inmediato

      const btn = document.getElementById('btnConfirmPayment');
      const originalText = btn ? btn.innerHTML : 'Confirmar Pago';

      try {
        const cajaAbierta = await validarCajaAbierta();
        if (!cajaAbierta) {
          alert('❌ La caja está cerrada.');
          return;
        }
        if (!selectedPurchase) return;

        const price = parseFloat(document.getElementById('paymentPrice').value);
        const paymentMethod = document.getElementById('paymentMethod').value;
        const comment = document.getElementById('paymentComment').value;

        if (isNaN(price) || price < 0) {
          alert('Ingrese un precio válido.');
          return;
        }

        // Activar bloqueo visual y estado cargando
        isProcessingPayment = true;
        if (btn) {
          btn.disabled = true;
          btn.innerHTML = '⏳ Cargando...';
        }

        const benefitPrice = currentPrices[selectedPurchase.coffeeType] ? currentPrices[selectedPurchase.coffeeType].benefitPrice : price;
        const total = price * selectedPurchase.quantity;
        const profit = (benefitPrice - price) * selectedPurchase.quantity;

        await db.collection('Compras').doc(selectedPurchase.id).update({
          pricePerQuintal: price,
          benefitPrice,
          total,
          profit,
          paid: true,
          paymentDate: getServerDate(),
          comment,
          paymentMethod
        });

        registrarAuditoria(
          'Pago realizado',
          selectedPurchase.receiptNumber,
          `Total Q${total.toFixed(2)} - ${paymentMethod}`
        );

        alert('✅ Pago registrado.');
        closePaymentModal();
        loadData();
      } catch (error) {
        console.error('Error al procesar pago:', error);
        alert('❌ Ocurrió un error al registrar el pago.');
      } finally {
        isProcessingPayment = false;
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = originalText;
        }
      }
    }

    function printReceipt(receiptNumber) {
      const p = allPurchases.find(item => item.receiptNumber === receiptNumber);
      if (!p) return;
      const logoUrl = 'https://drive.google.com/thumbnail?id=1sx_dfNXMrbpsb8gMn6UFEqT-RLmbMTGV&sz=w200';
      let html = `<div style="text-align: center; color: #000;"><img src="${logoUrl}" style="max-width: 50mm; height: auto;"><h3 style="font-size:12px; color:#000;">Dirección </h3><p style="margin: 2px 0; font-size: 11px;">Compra de Café</p><p style="margin: 2px 0; font-size: 11px;">--------------------------------</p></div>
      <div style="margin-bottom: 5px;"><strong>Recibo:</strong> ${p.receiptNumber}</div>
      <div style="margin-bottom: 5px;"><strong>Fecha:</strong> ${p.dateDisplay || p.date}</div>
      <div style="margin-bottom: 5px;"><strong>Cliente:</strong> ${p.clientName}</div>
      <div style="margin-bottom: 5px;"><strong>Tipo Café:</strong> ${p.coffeeType}</div>
      <div style="margin-bottom: 5px;"><strong>Cantidad:</strong> ${p.quantity} ${p.unit}</div>
      <div style="margin-bottom: 5px;"><strong>Estado:</strong> ${p.paid ? 'Pagado' : 'Pendiente'}</div>
      <div style="margin-bottom: 5px;"><strong>Total:</strong> Q${(p.total || 0).toFixed(2)}</div>`;
      if (p.comment) {
        html += `<br><p><strong>Observaciones:</strong></p><p>${p.comment}</p>`;
      }
      document.getElementById('ticketDetails').innerHTML = html;
      document.getElementById('thermalTicketModal').style.display = 'block';
    }

    function closeThermalTicketModal() {
      document.getElementById('thermalTicketModal').style.display = 'none';
    }

    async function openBatchPayment() {
      const cajaAbierta = await validarCajaAbierta();
      if (!cajaAbierta) {
        alert('❌ Debe abrir la caja antes de realizar pagos.');
        return;
      }
      const pendingPurchases = allPurchases.filter(p => !p.paid);
      if (pendingPurchases.length === 0) {
        alert('No hay compras pendientes.');
        return;
      }
      const clientName = pendingPurchases[0].clientName;
      const clientPending = pendingPurchases.filter(p => p.clientName === clientName);
      document.getElementById('batchClient').textContent = `${clientName} (${clientPending.length} compras)`;
      let html = '';
      let totalSum = 0;
      clientPending.forEach(p => {
        const pPrice = currentPrices[p.coffeeType] ? currentPrices[p.coffeeType].purchasePrice : 0;
        const subtotal = pPrice * p.quantity;
        totalSum += subtotal;
        html += `<div class="batch-payment-item" data-id="${p.id}"><p style="margin-bottom:8px;">Recibo: <span class="mono" style="color:var(--accent-agro);">${p.receiptNumber}</span> - ${p.quantity} ${p.unit}</p><input type="number" step="0.01" value="${pPrice.toFixed(2)}" class="batch-price-input" data-id="${p.id}" data-qty="${p.quantity}" oninput="updateBatchTotal()" style="width:100%;"></div>`;
      });
      document.getElementById('batchPaymentList').innerHTML = html;
      document.getElementById('batchTotalAmount').textContent = 'Q' + totalSum.toFixed(2);
      document.getElementById('batchPaymentModal').style.display = 'block';
    }

    function updateBatchTotal() {
      let totalSum = 0;
      document.querySelectorAll('.batch-payment-item').forEach(item => {
        const input = item.querySelector('.batch-price-input');
        totalSum += (parseFloat(input.getAttribute('data-qty')) || 0) * (parseFloat(input.value) || 0);
      });
      document.getElementById('batchTotalAmount').textContent = 'Q' + totalSum.toFixed(2);
    }

    function closeBatchPaymentModal() {
      document.getElementById('batchPaymentModal').style.display = 'none';
    }

    async function confirmBatchPayment() {
      if (isProcessingPayment) return;

      const btn = document.getElementById('btnConfirmBatchPayment');
      const originalText = btn ? btn.innerHTML : 'Confirmar Liquidación';

      try {
        const cajaAbierta = await validarCajaAbierta();
        if (!cajaAbierta) {
          alert('❌ La caja está cerrada.');
          return;
        }
        const items = document.querySelectorAll('.batch-payment-item');
        if (items.length === 0) return;

        // Activar bloqueo visual y estado cargando
        isProcessingPayment = true;
        if (btn) {
          btn.disabled = true;
          btn.innerHTML = '⏳ Cargando...';
        }

        let batch = db.batch();
        let recibosPagados = [];

        items.forEach(item => {
          const input = item.querySelector('.batch-price-input');
          const id = input.getAttribute('data-id');
          const price = parseFloat(input.value) || 0;
          const p = allPurchases.find(x => x.id === id);
          if (p) {
            const benefitPrice = currentPrices[p.coffeeType] ? currentPrices[p.coffeeType].benefitPrice : price;
            const total = price * p.quantity;
            batch.update(db.collection('Compras').doc(id), {
              pricePerQuintal: price,
              benefitPrice,
              total,
              profit: (benefitPrice - price) * p.quantity,
              paid: true,
              paymentDate: getServerDate(),
              paymentMethod: 'Efectivo'
            });
            recibosPagados.push(`${p.receiptNumber} (Q${total.toFixed(2)})`);
          }
        });

        await batch.commit();

        registrarAuditoria(
          'Pago por lotes realizado',
          'Lote',
          `Recibos liquidados: ${recibosPagados.join(', ')}`
        );

        alert('✅ Pago por lotes exitoso.');
        closeBatchPaymentModal();
        loadData();
      } catch (error) {
        console.error('Error en pago por lotes:', error);
        alert('❌ Error al procesar el pago por lotes.');
      } finally {
        isProcessingPayment = false;
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = originalText;
        }
      }
    }

    function loadCurrentWeekInline() {
      const now = new Date();
      currentWeekStartInline = new Date(now.setDate(now.getDate() - now.getDay() + 1));
      loadWeeklyReportInline();
    }

    function changeWeekInline(direction) {
      if (!currentWeekStartInline) currentWeekStartInline = new Date();
      currentWeekStartInline.setDate(currentWeekStartInline.getDate() + (direction * 7));
      loadWeeklyReportInline();
    }

    function loadWeeklyReportInline() {
      if (!currentWeekStartInline) currentWeekStartInline = new Date();
      const start = new Date(currentWeekStartInline);
      const end = new Date(start);
      end.setDate(end.getDate() + 6);
      const startStr = start.toISOString().split('T')[0];
      const endStr = end.toISOString().split('T')[0];

      const weekDisplay = document.getElementById('weekDisplayInline');
      if (weekDisplay) {
        weekDisplay.textContent = `${formatDateForDisplay(startStr)} al ${formatDateForDisplay(endStr)}`;
      }
      const results = document.getElementById('reportWeeklyResults');
      if (!results) return;

      const selectedClient = document.getElementById('reportWeeklyClient')?.value || '';
      const sortOrder = document.getElementById('reportWeeklySort')?.value || 'asc';

      let weeklyPurchases = [];
      let totalQty = 0, totalPaid = 0, totalProfit = 0;

      allPurchases.forEach(p => {
        if (p.date >= startStr && p.date <= endStr) {
          if (selectedClient && (p.clientName || '').trim() !== selectedClient) return;

          totalQty += parseFloat(p.quantity) || 0;
          if (p.paid) {
            totalPaid += parseFloat(p.total) || 0;
            totalProfit += parseFloat(p.profit) || 0;
          }
          weeklyPurchases.push(p);
        }
      });

      weeklyPurchases.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return sortOrder === 'asc'
          ? dateA.localeCompare(dateB)
          : dateB.localeCompare(dateA);
      });

      if (weeklyPurchases.length === 0) {
        results.innerHTML = `<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay compras registradas${selectedClient ? ` para ${selectedClient}` : ''} en esta semana.</p>`;
        return;
      }

      let html = `
        ${selectedClient ? `<h4 style="margin-bottom:12px; color:var(--accent-agro);">Productor: ${selectedClient}</h4>` : ''}
        <div class="stats" style="margin-bottom:15px;">
          <div class="stat-card amber"><div class="stat-label">Quintales Semana</div><div class="stat-value amber">${totalQty.toFixed(2)} qq</div></div>
          <div class="stat-card"><div class="stat-label">Monto Pagado</div><div class="stat-value agro">Q${totalPaid.toFixed(2)}</div></div>
          ${currentRole === 'SuperAdmin' ? `
            <div class="stat-card cyan"><div class="stat-label">Ganancia</div><div class="stat-value cyan">Q${totalProfit.toFixed(2)}</div></div>
          ` : ''}
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Recibo</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Total</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
      `;
      weeklyPurchases.forEach(p => {
        html += `<tr><td class="mono">${p.dateDisplay}</td><td class="mono">${p.receiptNumber}</td><td><b>${p.clientName}</b></td><td>${p.coffeeType}</td><td class="mono">${p.quantityDisplay}</td><td class="mono"><b>${p.totalDisplay}</b></td><td><span class="badge ${p.paid ? 'badge-success' : 'badge-danger'}">${p.paid ? 'Pagado' : 'Pendiente'}</span></td></tr>`;
      });
      html += `</tbody></table></div>`;
      results.innerHTML = html;
    }

    function loadMonthlyReportInline() {
      const yearSelect = document.getElementById('reportMonthlyYear');
      const monthSelect = document.getElementById('reportMonthlyMonth');
      const results = document.getElementById('reportMonthlyResults');
      if (!yearSelect || !monthSelect || !results) return;

      const year = parseInt(yearSelect.value);
      const month = parseInt(monthSelect.value);
      const selectedClient = document.getElementById('reportMonthlyClient')?.value || '';
      const sortOrder = document.getElementById('reportMonthlySort')?.value || 'asc';
      const monthNames = [null, 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

      let monthlyPurchases = [];
      let totalQty = 0, totalPaid = 0, totalProfit = 0;

      allPurchases.forEach(p => {
        if (!p.date) return;
        const parts = p.date.split('-');
        if (parseInt(parts[0]) === year && parseInt(parts[1]) === month) {
          if (selectedClient && (p.clientName || '').trim() !== selectedClient) return;

          totalQty += parseFloat(p.quantity) || 0;
          if (p.paid) {
            totalPaid += parseFloat(p.total) || 0;
            totalProfit += parseFloat(p.profit) || 0;
          }
          monthlyPurchases.push(p);
        }
      });

      monthlyPurchases.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return sortOrder === 'asc'
          ? dateA.localeCompare(dateB)
          : dateB.localeCompare(dateA);
      });

      if (monthlyPurchases.length === 0) {
        results.innerHTML = `<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay compras${selectedClient ? ` de ${selectedClient}` : ''} en ${monthNames[month]} ${year}.</p>`;
        return;
      }

      let html = `
        <h4 style="margin-bottom:15px;">
          Reporte Mensual: ${monthNames[month]} ${year}
          ${selectedClient ? ` — <span style="color:var(--accent-agro);">${selectedClient}</span>` : ''}
        </h4>
        <div class="stats" style="margin-bottom:15px;">
          <div class="stat-card amber"><div class="stat-label">Quintales Mes</div><div class="stat-value amber">${totalQty.toFixed(2)} qq</div></div>
          <div class="stat-card"><div class="stat-label">Monto Pagado</div><div class="stat-value agro">Q${totalPaid.toFixed(2)}</div></div>
          ${currentRole === 'SuperAdmin' ? `
            <div class="stat-card cyan"><div class="stat-label">Ganancia</div><div class="stat-value cyan">Q${totalProfit.toFixed(2)}</div></div>
          ` : ''}
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Recibo</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Total</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
      `;
      monthlyPurchases.forEach(p => {
        html += `<tr><td class="mono">${p.dateDisplay}</td><td class="mono">${p.receiptNumber}</td><td><b>${p.clientName}</b></td><td>${p.coffeeType}</td><td class="mono">${p.quantityDisplay}</td><td class="mono"><b>${p.totalDisplay}</b></td><td><span class="badge ${p.paid ? 'badge-success' : 'badge-danger'}">${p.paid ? 'Pagado' : 'Pendiente'}</span></td></tr>`;
      });
      html += `</tbody></table></div>`;
      results.innerHTML = html;
    }

    function loadDateRangeReport() {
      const startDate = document.getElementById('rangeStartDate')?.value || '';
      const endDate = document.getElementById('rangeEndDate')?.value || '';
      const selectedClient = document.getElementById('rangeClientFilter')?.value || '';
      const sortOrder = document.getElementById('rangeSortOrder')?.value || 'asc';
      const results = document.getElementById('reportDateRangeResults');

      if (!results) return;

      if (!startDate || !endDate) {
        results.innerHTML = '<p style="text-align:center; padding:20px; color:var(--text-secondary);">Seleccione una fecha inicial y una fecha final.</p>';
        currentDateRangeData = [];
        return;
      }

      if (startDate > endDate) {
        results.innerHTML = '<div class="alert alert-info">⚠️ La fecha inicial no puede ser mayor que la fecha final.</div>';
        currentDateRangeData = [];
        return;
      }

      let totalQty = 0;
      let totalPaid = 0;
      let totalProfit = 0;
      let pendingCount = 0;

      currentDateRangeData = allPurchases.filter(p => {
        if (!p.date) return false;
        const inRange = p.date >= startDate && p.date <= endDate;
        const matchesClient = !selectedClient || (p.clientName || '').trim() === selectedClient;
        return inRange && matchesClient;
      });

      currentDateRangeData.sort((a, b) => {
        const dateA = a.date || '';
        const dateB = b.date || '';
        return sortOrder === 'asc'
          ? dateA.localeCompare(dateB)
          : dateB.localeCompare(dateA);
      });

      currentDateRangeData.forEach(p => {
        totalQty += parseFloat(p.quantity) || 0;
        if (p.paid) {
          totalPaid += parseFloat(p.total) || 0;
          totalProfit += parseFloat(p.profit) || 0;
        } else {
          pendingCount++;
        }
      });

      if (currentDateRangeData.length === 0) {
        results.innerHTML = `<p style="text-align:center; padding:20px; color:var(--text-secondary);">No hay compras registradas entre ${formatDateForDisplay(startDate)} y ${formatDateForDisplay(endDate)}${selectedClient ? ` para ${selectedClient}` : ''}.</p>`;
        return;
      }

      const isSuperAdmin = currentRole === 'SuperAdmin';

      let html = `
        <h4 style="margin-bottom:15px;">
          Período: <span class="mono" style="color:var(--accent-agro);">${formatDateForDisplay(startDate)} al ${formatDateForDisplay(endDate)}</span>
          ${selectedClient ? ` — Productor: <span style="color:var(--accent-amber);">${selectedClient}</span>` : ''}
        </h4>
        <div class="stats" style="margin-bottom:15px;">
          <div class="stat-card">
            <div class="stat-label">Total Compras</div>
            <div class="stat-value">${currentDateRangeData.length} <span style="font-size:13px; color:var(--text-secondary);">(${pendingCount} pend.)</span></div>
          </div>
          <div class="stat-card amber">
            <div class="stat-label">Total Quintales</div>
            <div class="stat-value amber">${totalQty.toFixed(2)} qq</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Monto Pagado</div>
            <div class="stat-value agro">Q${totalPaid.toFixed(2)}</div>
          </div>
          ${isSuperAdmin ? `
            <div class="stat-card cyan">
              <div class="stat-label">Ganancia</div>
              <div class="stat-value cyan">Q${totalProfit.toFixed(2)}</div>
            </div>
          ` : ''}
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Recibo</th>
                <th>Cliente</th>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Precio/qq</th>
                <th>Total</th>
                ${isSuperAdmin ? '<th>Ganancia</th>' : ''}
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
      `;

      currentDateRangeData.forEach(p => {
        html += `
          <tr>
            <td class="mono">${p.dateDisplay}</td>
            <td class="mono" style="color:var(--accent-agro);">${p.receiptNumber}</td>
            <td><b>${p.clientName}</b></td>
            <td>${p.coffeeType}</td>
            <td class="mono">${p.quantityDisplay}</td>
            <td class="mono">${p.pricePerQuintalDisplay}</td>
            <td class="mono"><b>${p.totalDisplay}</b></td>
            ${isSuperAdmin ? `<td class="mono"><span class="${p.profit >= 0 ? 'profit-positive' : 'profit-negative'}">${p.profitDisplay}</span></td>` : ''}
            <td><span class="badge ${p.paid ? 'badge-success' : 'badge-danger'}">${p.paid ? 'Pagado' : 'Pendiente'}</span></td>
          </tr>
        `;
      });

      html += `</tbody></table></div>`;
      results.innerHTML = html;
    }

    function loadAuditReport() {
      const results = document.getElementById('reportAuditResults');
      results.innerHTML = '<div class="loading">Cargando...</div>';
      const userFilter = document.getElementById('auditSearchUser').value.toLowerCase();
      const actionFilter = document.getElementById('auditSearchAction').value.toLowerCase();
      db.collection('Auditoria')
        .orderBy('timestamp', 'desc')
        .limit(300)
        .get()
        .then(snapshot => {
          let html = `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Fecha</th>
                  <th>Hora</th>
                  <th>Usuario</th>
                  <th>Acción</th>
                  <th>Documento</th>
                  <th>Detalle</th>
                </tr>
              </thead>
              <tbody>
          `;
          let registros = 0;
          snapshot.forEach(doc => {
            const a = doc.data();
            const usuario = (a.usuario || '').toLowerCase();
            const accion = (a.accion || '').toLowerCase();
            if (userFilter && !usuario.includes(userFilter)) return;
            if (actionFilter && !accion.includes(actionFilter)) return;
            registros++;
            html += `
            <tr>
              <td class="mono">${a.fecha || ''}</td>
              <td class="mono">${a.hora || ''}</td>
              <td><b>${a.usuario || ''}</b></td>
              <td>${a.accion || ''}</td>
              <td class="mono">${a.documento || ''}</td>
              <td>${a.detalle || ''}</td>
            </tr>
            `;
          });
          if (registros === 0) {
            html += `<tr><td colspan="6" style="text-align:center; color:var(--text-secondary);">No hay registros</td></tr>`;
          }
          html += `</tbody></table></div>`;
          results.innerHTML = html;
        });
    }

    function exportPurchasesExcel() {
      const data = allPurchases.map(p => ({
        Recibo: p.receiptNumber,
        Cliente: p.clientName,
        TipoCafe: p.coffeeType,
        Cantidad: p.quantity,
        Unidad: p.unit,
        PrecioCompra: p.pricePerQuintal,
        PrecioBeneficio: p.benefitPrice,
        Total: p.total,
        Ganancia: p.profit,
        Estado: p.paid ? 'Pagado' : 'Pendiente',
        FechaCompra: p.date,
        FechaPago: p.paymentDate,
        Usuario: p.user
      }));
      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Compras");
      const fecha = getServerDate();
      XLSX.writeFile(workbook, `Compras_${fecha}.xlsx`);
    }
    
    function loadDashboard() {
      let totalQty = 0;
      let totalPaid = 0;
      let totalProfit = 0;
      const tiposCafe = {};
      allPurchases.forEach(p => {
        totalQty += parseFloat(p.quantity) || 0;
        if (p.paid) {
          totalPaid += parseFloat(p.total) || 0;
          totalProfit += parseFloat(p.profit) || 0;
        }
        const tipo = p.coffeeType || 'Sin Tipo';
        tiposCafe[tipo] = (tiposCafe[tipo] || 0) + (parseFloat(p.quantity) || 0);
      });
      document.getElementById('dashboardQty').textContent = totalQty.toFixed(2);
      document.getElementById('dashboardPaid').textContent = 'Q' + totalPaid.toFixed(2);
      document.getElementById('dashboardProfit').textContent = 'Q' + totalProfit.toFixed(2);
      const labels = Object.keys(tiposCafe);
      const values = Object.values(tiposCafe);
      const ctx = document.getElementById('coffeeTypeChart');
      if (!ctx) return;
      if (coffeeTypeChart) {
        coffeeTypeChart.destroy();
      }
      coffeeTypeChart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: labels,
          datasets: [{
            data: values,
            borderColor: '#111917',
            borderWidth: 2,
            backgroundColor: [
              '#10B981', // Esmeralda Agro
              '#F59E0B', // Ámbar Cosecha
              '#06B6D4', // Cian Telemetría
              '#34D399', // Verde Claro
              '#D97706', // Cobre
              '#64748B'  // Acero
            ]
          }]
        },
        options: {
          responsive: true,
          plugins: {
            title: {
              display: true,
              text: 'Distribución por Tipo de Café (qq)',
              color: '#F1F5F9',
              font: { family: 'Plus Jakarta Sans', size: 14 }
            },
            legend: {
              position: 'bottom',
              labels: { color: '#94A3B8', font: { family: 'Plus Jakarta Sans' } }
            }
          }
        }
      });  
      const proveedores = {};
      allPurchases.forEach(p => {
        proveedores[p.clientName] = (proveedores[p.clientName] || 0) + (parseFloat(p.quantity) || 0);
      });
      const top10 = Object.entries(proveedores).sort((a,b) => b[1] - a[1]).slice(0,10);
      let html = `
      <div class="table-container">
        <table>
          <thead>
            <tr>
              <th>Productor</th>
              <th>Quintales</th>
            </tr>
          </thead>
          <tbody>
      `;
      top10.forEach(item => {
        html += `
        <tr>
          <td>${item[0]}</td>
          <td class="mono" style="color:var(--accent-agro);"><b>${item[1].toFixed(2)} qq</b></td>
        </tr>
        `;
      });
      html += `</tbody></table></div>`;
      document.getElementById('topProvidersTable').innerHTML = html;  
    }
    
    function initClientMonthReport() {
      const yearSelect = document.getElementById('clientMonthYear');
      const clientSelect = document.getElementById('clientMonthClient');
      if (!yearSelect || !clientSelect) return;
      yearSelect.innerHTML = '';
      const currentYear = new Date().getFullYear();
      for(let y=currentYear; y>=2023; y--) {
        const opt = document.createElement('option');
        opt.value = y;
        opt.textContent = y;
        yearSelect.appendChild(opt);
      }
      clientSelect.innerHTML = '<option value="">Seleccione Cliente</option>';
      allClients.forEach(client => {
        const opt = document.createElement('option');
        opt.value = client;
        opt.textContent = client;
        clientSelect.appendChild(opt);
      });
    }

    function loadClientMonthReport() {
      const year = document.getElementById('clientMonthYear').value;
      const month = document.getElementById('clientMonthMonth').value;
      const client = document.getElementById('clientMonthClient').value;
      if (!year || !month || !client) return;
      const compras = allPurchases.filter(p => {
        if (p.clientName !== client) return false;
        if (!p.date) return false;
        const parts = p.date.split('-');
        return (parseInt(parts[0]) === parseInt(year) && parseInt(parts[1]) === parseInt(month));
      });
      let totalQty = 0;
      let totalPaid = 0;
      let totalProfit = 0;
      compras.forEach(c => {
        totalQty += parseFloat(c.quantity) || 0;
        totalPaid += parseFloat(c.total) || 0;
        totalProfit += parseFloat(c.profit) || 0;
      });
      let html = `
        <div class="stats">
          <div class="stat-card">
            <div class="stat-label">Compras</div>
            <div class="stat-value">${compras.length}</div>
          </div>
          <div class="stat-card amber">
            <div class="stat-label">Quintales</div>
            <div class="stat-value amber">${totalQty.toFixed(2)}</div>
          </div>
          <div class="stat-card">
            <div class="stat-label">Total Pagado</div>
            <div class="stat-value agro">Q${totalPaid.toFixed(2)}</div>
          </div>
          ${currentRole === 'SuperAdmin' ? `
            <div class="stat-card cyan">
              <div class="stat-label">Ganancia</div>
              <div class="stat-value cyan">Q${totalProfit.toFixed(2)}</div>
            </div>
          ` : ''}
        </div>
        <div class="table-container">
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Recibo</th>
                <th>Tipo</th>
                <th>Cantidad</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
      `;
      compras.forEach(c => {
        html += `
          <tr>
            <td class="mono">${c.dateDisplay}</td>
            <td class="mono">${c.receiptNumber}</td>
            <td>${c.coffeeType}</td>
            <td class="mono">${c.quantityDisplay}</td>
            <td class="mono">${c.totalDisplay}</td>
          </tr>
        `;
      });
      html += `</tbody></table></div>`;
      document.getElementById('clientMonthResults').innerHTML = html;
    }

    function exportClientMonthExcel() {
      const year = document.getElementById('clientMonthYear').value;
      const month = document.getElementById('clientMonthMonth').value;
      const client = document.getElementById('clientMonthClient').value;
      if (!year || !month || !client) {
        alert('Seleccione año, mes y cliente.');
        return;
      }
      const compras = allPurchases.filter(p => {
        if (p.clientName !== client) return false;
        if (!p.date) return false;
        const parts = p.date.split('-');
        return (parseInt(parts[0]) === parseInt(year) && parseInt(parts[1]) === parseInt(month));
      });
      if (compras.length === 0) {
        alert('No hay datos para exportar.');
        return;
      }
      const data = compras.map(c => ({
        Fecha: c.dateDisplay,
        Recibo: c.receiptNumber,
        Cliente: c.clientName,
        TipoCafe: c.coffeeType,
        Cantidad: c.quantity,
        Unidad: c.unit,
        PrecioCompra: c.pricePerQuintal,
        PrecioBeneficio: c.benefitPrice,
        Total: c.total,
        Ganancia: c.profit,
        Estado: c.paid ? 'Pagado' : 'Pendiente',
        FechaPago: c.paymentDateDisplay || ''
      }));
      const worksheet = XLSX.utils.json_to_sheet(data);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Cliente Mensual');
      const monthNames = ['', 'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
      const safeClient = client.replace(/[^\w\s]/gi, '').replace(/\s+/g, '_');
      XLSX.writeFile(workbook, `Cliente_${safeClient}_${monthNames[parseInt(month)]}_${year}.xlsx`);
    }

    function toggleUsersPanel() {
      const panel = document.getElementById('usersPanel');
      const purchaseForm = document.getElementById('purchaseForm');
      const reportsSection = document.getElementById('reportsSection');
      const priceManager = document.getElementById('priceManager');
      purchaseForm.classList.add('hidden');
      reportsSection.classList.add('hidden');
      priceManager.classList.add('hidden');
      panel.classList.toggle('hidden');
      if (!panel.classList.contains('hidden')) {
        loadUsersList();
      }
      showMainView(panel.classList.contains('hidden'));
    }

    async function createUser() {
      const username = document.getElementById('newUsername').value.trim();
      const password = document.getElementById('newPassword').value.trim();
      const role = document.getElementById('newRole').value;
      if (!username || !password) {
        alert('Ingrese usuario y contraseña.');
        return;
      }
      try {
        const email = username + '@sistemacafe.local';
        await firebase.auth().createUserWithEmailAndPassword(email, password);
        await db.collection('Usuarios').add({
          Usuario: username,
          Rol: role,
          Activo: true,
          FechaCreacion: getServerDate(),
          CreadoPor: currentUser
        });
        alert('✅ Usuario creado correctamente.\n\nFirebase ha iniciado sesión con el nuevo usuario.\nVuelva a ingresar como master para continuar.');
      } catch (error) {
        console.error(error);
        alert('Error al crear usuario:\n' + error.message);
      }
    }
      
    function openEditPurchase(id) {
      const compra = allPurchases.find(p => p.id === id);
      if (!compra) return;
      selectedPurchaseEdit = compra;
      document.getElementById('editClientName').value = compra.clientName;
      document.getElementById('editPurchaseDate').value = compra.date;
      document.getElementById('editCoffeeType').value = compra.coffeeType;
      document.getElementById('editQuantity').value = compra.quantity;
      document.getElementById('editUnit').value = compra.unit;
      document.getElementById('editReason').value = '';
      document.getElementById('editPurchaseModal').style.display = 'block';
    }

    function closeEditPurchaseModal() {
      document.getElementById('editPurchaseModal').style.display = 'none';
      selectedPurchaseEdit = null;
    }

    async function saveEditedPurchase() {
      if (!selectedPurchaseEdit) return;
      const clientName = document.getElementById('editClientName').value.trim();
      const purchaseDate = document.getElementById('editPurchaseDate').value;
      const coffeeType = document.getElementById('editCoffeeType').value;
      const quantity = parseFloat(document.getElementById('editQuantity').value);
      const unit = document.getElementById('editUnit').value;
      const reason = document.getElementById('editReason').value.trim();
      if (!clientName || !purchaseDate || isNaN(quantity) || quantity <= 0) {
        alert('Complete todos los campos correctamente.');
        return;
      }
      if (!reason) {
        alert('Debe indicar el motivo de la modificación.');
        return;
      }
      try {
        const detalleAnterior = `Cliente: ${selectedPurchaseEdit.clientName} Fecha: ${selectedPurchaseEdit.date} Tipo: ${selectedPurchaseEdit.coffeeType} Cantidad: ${selectedPurchaseEdit.quantity} Unidad: ${selectedPurchaseEdit.unit}`;
        const detalleNuevo = `Cliente: ${clientName} Fecha: ${purchaseDate} Tipo: ${coffeeType} Cantidad: ${quantity} Unidad: ${unit}`;

        await db.collection('Compras').doc(selectedPurchaseEdit.id).update({
          clientName: clientName,
          date: purchaseDate,
          coffeeType: coffeeType,
          quantity: quantity,
          unit: unit
        });

        registrarAuditoria(
          'Edición de compra',
          selectedPurchaseEdit.receiptNumber,
          `Motivo: ${reason} | ANTES: ${detalleAnterior} | DESPUÉS: ${detalleNuevo}`
        );
        alert('✅ Compra actualizada correctamente.');
        closeEditPurchaseModal();
        loadData();
      } catch (error) {
        console.error(error);
        alert('Error al actualizar la compra.');
      }
    }

    function initTheme() {
      const savedTheme = localStorage.getItem('agroTheme') || 'dark';
      applyTheme(savedTheme);
    }

    function toggleTheme() {
      const isLight = document.body.classList.contains('light-mode');
      const newTheme = isLight ? 'dark' : 'light';
      localStorage.setItem('agroTheme', newTheme);
      applyTheme(newTheme);

      // Si el dashboard está visible, redibuja la gráfica para actualizar el color de texto/bordes
      const dashboardTab = document.getElementById('reportDashboard');
      if (dashboardTab && !dashboardTab.classList.contains('hidden')) {
        loadDashboard();
      }
    }

    function applyTheme(theme) {
      if (theme === 'light') {
        document.body.classList.add('light-mode');
        document.body.classList.remove('dark-mode');
      } else {
        document.body.classList.add('dark-mode');
        document.body.classList.remove('light-mode');
      }
    }

    let selectedVoidPurchase = null;

    function openVoidPaymentModal(id) {
      const compra = allPurchases.find(p => p.id === id);
      if (!compra) return;
      selectedVoidPurchase = compra;

      document.getElementById('voidPaymentDetails').innerHTML = `
        <p><strong>Recibo:</strong> <span class="mono" style="color:var(--accent-agro);">${compra.receiptNumber}</span></p>
        <p><strong>Productor:</strong> ${compra.clientName}</p>
        <p><strong>Detalle:</strong> ${compra.coffeeType} — ${compra.quantityDisplay}</p>
        <p><strong>Monto Pagado:</strong> <span class="mono" style="color:var(--accent-amber); font-weight:bold;">${compra.totalDisplay}</span> (${compra.paymentMethod || 'Efectivo'})</p>
        <p><strong>Fecha de Pago:</strong> <span class="mono">${compra.paymentDateDisplay || '-'}</span></p>
      `;

      document.getElementById('voidActionType').value = 'revert';
      document.getElementById('voidPaymentReason').value = '';
      document.getElementById('voidPaymentModal').style.display = 'block';
    }

    function closeVoidPaymentModal() {
      document.getElementById('voidPaymentModal').style.display = 'none';
      selectedVoidPurchase = null;
    }

    async function executeVoidPayment() {
      if (!selectedVoidPurchase) return;

      const actionType = document.getElementById('voidActionType').value;
      const reason = document.getElementById('voidPaymentReason').value.trim();

      if (!reason) {
        alert('❌ Debe escribir un comentario o motivo para que quede registrado en la bitácora.');
        return;
      }

      const btn = document.getElementById('btnExecuteVoid');
      const originalText = btn ? btn.innerHTML : 'Confirmar Corrección';

      try {
        if (btn) {
          btn.disabled = true;
          btn.innerHTML = '⏳ Cargando...';
        }

        const docRef = db.collection('Compras').doc(selectedVoidPurchase.id);
        const resumenOriginal = `Cliente: ${selectedVoidPurchase.clientName} | Café: ${selectedVoidPurchase.coffeeType} (${selectedVoidPurchase.quantityDisplay}) | Monto: Q${(selectedVoidPurchase.total || 0).toFixed(2)} | Método: ${selectedVoidPurchase.paymentMethod || 'Efectivo'} | Fecha Pago: ${selectedVoidPurchase.paymentDate}`;

        if (actionType === 'revert') {
          // 1. Regresar la compra a PENDIENTE y limpiar los valores de cobro
          await docRef.update({
            paid: false,
            pricePerQuintal: 0,
            benefitPrice: 0,
            total: 0,
            profit: 0,
            paymentDate: '',
            comment: `[PAGO ANULADO: ${reason}]`
          });

          registrarAuditoria(
            'Anulación de pago (Revertido a Pendiente)',
            selectedVoidPurchase.receiptNumber,
            `Motivo: ${reason} | DATOS ANULADOS: ${resumenOriginal}`
          );

          alert('✅ Pago anulado correctamente. El recibo volvió a estado Pendiente y se registró en bitácora.');
        } else if (actionType === 'delete') {
          // 2. Eliminar por completo el documento de Firebase
          await docRef.delete();

          registrarAuditoria(
            'Eliminación de registro/pago duplicado',
            selectedVoidPurchase.receiptNumber,
            `Motivo: ${reason} | REGISTRO ELIMINADO DE FIREBASE: ${resumenOriginal}`
          );

          alert('✅ Registro eliminado de Firebase y documentado en la bitácora.');
        }

        closeVoidPaymentModal();
        loadData();
      } catch (error) {
        console.error('Error al anular/eliminar pago:', error);
        alert('❌ Error al procesar la corrección en Firebase.');
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = originalText;
        }
      }
    }

    function loadUsersList() {
      if (currentRole !== 'SuperAdmin') return;

      const container = document.getElementById('usersListContainer');
      if (!container) return;

      container.innerHTML = '<div class="loading">Cargando usuarios...</div>';

      db.collection('Usuarios').get().then(snapshot => {
        if (snapshot.empty) {
          container.innerHTML = '<p style="text-align:center; color:var(--text-secondary);">No hay usuarios registrados.</p>';
          return;
        }

        let html = `
          <div class="table-container">
            <table>
              <thead>
                <tr>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th>Fecha Creación</th>
                  <th>Acciones</th>
                </tr>
              </thead>
              <tbody>
        `;

        snapshot.forEach(doc => {
          const u = doc.data();
          const username = u.Usuario || '';
          const role = u.Rol || 'Comprador';
          const fecha = u.FechaCreacion ? formatDateForDisplay(u.FechaCreacion) : '-';
          const isCurrentUser = username === currentUser;

          html += `
            <tr>
              <td><b>${username}</b> ${isCurrentUser ? '<span class="badge badge-success" style="margin-left:6px;">Tú</span>' : ''}</td>
              <td>${role}</td>
              <td class="mono">${fecha}</td>
              <td style="white-space:nowrap;">
                ${isCurrentUser
                  ? '<span style="color:var(--text-secondary); font-size:12px;">Sesión activa</span>'
                  : `<button class="btn btn-warning" style="padding:5px 10px; font-size:11px;" onclick="deleteUser('${doc.id}', '${username.replace(/'/g, "\\'")}', '${role}', this)">🗑️ Eliminar</button>`
                }
              </td>
            </tr>
          `;
        });

        html += `</tbody></table></div>`;
        container.innerHTML = html;
      }).catch(error => {
        console.error('Error al cargar usuarios:', error);
        container.innerHTML = '<p style="color:var(--accent-danger);">❌ Error al cargar la lista de usuarios.</p>';
      });
    }

    function deleteUser(docId, username, role, btnElement) {
      if (currentRole !== 'SuperAdmin') {
        alert('⛔ Acceso denegado: Solo un usuario SuperAdmin puede eliminar usuarios.');
        return;
      }

      if (username === currentUser) {
        alert('❌ No puedes eliminar tu propio usuario con la sesión activa.');
        return;
      }

      const confirmar = confirm(
        `¿Está seguro de eliminar al usuario "${username}" (Rol: ${role})?\n\nYa no podrá iniciar sesión en el sistema.`
      );
      if (!confirmar) return;

      runWithLock(`deleteUser_${docId}`, btnElement, async () => {
        await db.collection('Usuarios').doc(docId).delete();

        registrarAuditoria(
          'Eliminación de usuario',
          username,
          `Rol anterior: ${role} | Eliminado por: ${currentUser}`
        );

        alert(`✅ Usuario "${username}" eliminado correctamente.`);
        loadUsersList();
      });
    }
