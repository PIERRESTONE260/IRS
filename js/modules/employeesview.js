// ============================================================================
// IBMS - Module Employés & Présences
// ============================================================================
import {
  listEmployees,
  createEmployee,
  updateEmployee,
  listAttendancesByDate,
  saveAttendanceRecord,
} from '../services/employeeService.js';
import { hasPermission } from '../core/permissions.js';
import { formatNativeMoney, formatDate } from '../utils/formatters.js';
import { isNonEmptyString, isNonNegativeNumber } from '../utils/validators.js';
import { escapeHtml, openModal, closeModal, showToast, renderEmptyState } from '../utils/ui.js';
import { handleError } from '../utils/errorHandler.js';

function getEmployeeStatusBadge(status) {
  const map = {
    active: '<span class="badge badge-soft-success">Actif</span>',
    suspended: '<span class="badge badge-soft-warning">Suspendu</span>',
    terminated: '<span class="badge badge-soft-danger">Sorti</span>',
  };
  return map[status] || `<span class="badge badge-soft-navy">${escapeHtml(status)}</span>`;
}

function getAttendanceStatusBadge(status) {
  const map = {
    present: '<span class="badge badge-soft-success">Présent</span>',
    late: '<span class="badge badge-soft-warning">En retard</span>',
    absent: '<span class="badge badge-soft-danger">Absent</span>',
    leave: '<span class="badge badge-soft-info">Congé</span>',
    half_day: '<span class="badge badge-soft-navy">Demi-journée</span>',
  };
  return map[status] || '<span class="badge bg-light text-muted border">Non pointé</span>';
}

function openEmployeeModal(existing = null, onSaved = null) {
  const isEdit = Boolean(existing);
  const generatedCode = 'EMP-' + Math.floor(100 + Math.random() * 900);

  openModal({
    title: isEdit ? `Modifier l'employé : ${existing.full_name}` : 'Nouvel employé',
    size: 'lg',
    bodyHtml: `
      <form id="employeeForm" novalidate>
        <div class="row g-3">
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Matricule *</label>
            <input type="text" class="form-control" id="empCode" value="${escapeHtml(existing?.employee_code || generatedCode)}" required />
          </div>
          <div class="col-md-8">
            <label class="form-label fw-semibold small">Nom complet *</label>
            <input type="text" class="form-control" id="empFullName" value="${escapeHtml(existing?.full_name || '')}" required />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Poste / Fonction *</label>
            <input type="text" class="form-control" id="empJobTitle" value="${escapeHtml(existing?.job_title || '')}" required />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Département</label>
            <input type="text" class="form-control" id="empDepartment" value="${escapeHtml(existing?.department || '')}" placeholder="Ex: Ventes, Comptabilité, Logistique" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">Téléphone</label>
            <input type="tel" class="form-control" id="empPhone" value="${escapeHtml(existing?.phone || '')}" />
          </div>
          <div class="col-md-6">
            <label class="form-label fw-semibold small">E-mail</label>
            <input type="email" class="form-control" id="empEmail" value="${escapeHtml(existing?.email || '')}" />
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Date d'embauche *</label>
            <input type="date" class="form-control" id="empHireDate" value="${escapeHtml(existing?.hire_date || new Date().toISOString().slice(0, 10))}" required />
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Salaire de base</label>
            <input type="number" step="0.01" min="0" class="form-control" id="empSalary" value="${escapeHtml(existing?.base_salary ?? 0)}" />
          </div>
          <div class="col-md-4">
            <label class="form-label fw-semibold small">Devise salaire & Statut</label>
            <div class="input-group">
              <select class="form-select" id="empCurrency">
                <option value="USD" ${(existing?.salary_currency || 'USD') === 'USD' ? 'selected' : ''}>USD</option>
                <option value="CDF" ${existing?.salary_currency === 'CDF' ? 'selected' : ''}>CDF</option>
              </select>
              <select class="form-select" id="empStatus">
                <option value="active" ${(existing?.status || 'active') === 'active' ? 'selected' : ''}>Actif</option>
                <option value="suspended" ${existing?.status === 'suspended' ? 'selected' : ''}>Suspendu</option>
                <option value="terminated" ${existing?.status === 'terminated' ? 'selected' : ''}>Sorti</option>
              </select>
            </div>
          </div>
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveEmployeeModal">
        ${isEdit ? 'Enregistrer les modifications' : 'Ajouter l\'employé'}
      </button>
    `,
  });

  document.getElementById('btnSaveEmployeeModal').addEventListener('click', async () => {
    const code = document.getElementById('empCode').value;
    const fullName = document.getElementById('empFullName').value;
    const jobTitle = document.getElementById('empJobTitle').value;
    const hireDate = document.getElementById('empHireDate').value;
    const salary = document.getElementById('empSalary').value;

    if (!isNonEmptyString(code, 2) || !isNonEmptyString(fullName, 2) || !isNonEmptyString(jobTitle, 2) || !hireDate) {
      showToast('Veuillez remplir le matricule, le nom complet, le poste et la date d\'embauche.', 'warning');
      return;
    }

    if (!isNonNegativeNumber(salary)) {
      showToast('Le salaire de base doit être positif ou nul.', 'warning');
      return;
    }

    const payload = {
      employee_code: code,
      full_name: fullName,
      job_title: jobTitle,
      department: document.getElementById('empDepartment').value,
      phone: document.getElementById('empPhone').value,
      email: document.getElementById('empEmail').value,
      hire_date: hireDate,
      base_salary: Number(salary),
      salary_currency: document.getElementById('empCurrency').value,
      status: document.getElementById('empStatus').value,
    };

    try {
      if (isEdit) {
        await updateEmployee(existing.id, payload);
        showToast('Fiche employé mise à jour.', 'success');
      } else {
        await createEmployee(payload);
        showToast('Nouvel employé ajouté avec succès.', 'success');
      }
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Employés');
    }
  });
}

function openAttendanceModal(employee, existingAtt, attendanceDate, onSaved) {
  openModal({
    title: `Pointage — ${employee.full_name} (${formatDate(attendanceDate)})`,
    bodyHtml: `
      <form id="attendanceForm">
        <div class="mb-3">
          <label class="form-label fw-semibold small">Statut de présence *</label>
          <select class="form-select" id="attStatus">
            <option value="present" ${(existingAtt?.status || 'present') === 'present' ? 'selected' : ''}>Présent</option>
            <option value="late" ${existingAtt?.status === 'late' ? 'selected' : ''}>En retard</option>
            <option value="absent" ${existingAtt?.status === 'absent' ? 'selected' : ''}>Absent</option>
            <option value="leave" ${existingAtt?.status === 'leave' ? 'selected' : ''}>Congé</option>
            <option value="half_day" ${existingAtt?.status === 'half_day' ? 'selected' : ''}>Demi-journée</option>
          </select>
        </div>
        <div class="row g-3 mb-3">
          <div class="col-6">
            <label class="form-label fw-semibold small">Heure d'arrivée</label>
            <input type="time" class="form-control" id="attCheckIn" value="${escapeHtml(existingAtt?.check_in_time || '08:00')}" />
          </div>
          <div class="col-6">
            <label class="form-label fw-semibold small">Heure de départ</label>
            <input type="time" class="form-control" id="attCheckOut" value="${escapeHtml(existingAtt?.check_out_time || '')}" />
          </div>
        </div>
        <div class="mb-1">
          <label class="form-label fw-semibold small">Observation / Motif</label>
          <input type="text" class="form-control" id="attNotes" value="${escapeHtml(existingAtt?.notes || '')}" placeholder="Optionnel" />
        </div>
      </form>
    `,
    footerHtml: `
      <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Annuler</button>
      <button type="button" class="btn btn-navy" id="btnSaveAttendanceModal">Enregistrer le pointage</button>
    `,
  });

  document.getElementById('btnSaveAttendanceModal').addEventListener('click', async () => {
    try {
      await saveAttendanceRecord({
        employeeId: employee.id,
        attendanceDate,
        status: document.getElementById('attStatus').value,
        checkInTime: document.getElementById('attCheckIn').value,
        checkOutTime: document.getElementById('attCheckOut').value,
        notes: document.getElementById('attNotes').value,
      });
      showToast(`Présence enregistrée pour ${employee.full_name}.`, 'success');
      closeModal();
      if (typeof onSaved === 'function') await onSaved();
    } catch (err) {
      handleError(err, 'Présences');
    }
  });
}

export async function render(container) {
  const canManage = hasPermission('employees.manage');
  const todayStr = new Date().toISOString().slice(0, 10);

  container.innerHTML = `
    <ul class="nav nav-tabs mb-4" id="empModuleTabs" role="tablist">
      <li class="nav-item" role="presentation">
        <button class="nav-link active fw-semibold" id="tabEmployeesList" data-bs-toggle="tab" data-bs-target="#paneEmployeesList" type="button" role="tab">
          <i class="bi bi-people me-1"></i> Répertoire des employés
        </button>
      </li>
      <li class="nav-item" role="presentation">
        <button class="nav-link fw-semibold" id="tabAttendances" data-bs-toggle="tab" data-bs-target="#paneAttendances" type="button" role="tab">
          <i class="bi bi-calendar-check me-1"></i> Suivi des présences
        </button>
      </li>
    </ul>

    <div class="tab-content">
      <!-- ONGLET 1 : EMPLOYÉS -->
      <div class="tab-pane fade show active" id="paneEmployeesList" role="tabpanel">
        <div class="ibms-card">
          <div class="ibms-card-header">
            <div class="d-flex flex-wrap gap-2 align-items-center flex-grow-1">
              <div class="input-group" style="max-width: 290px;">
                <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
                <input type="search" class="form-control form-control-sm" id="empSearchInput" placeholder="Rechercher nom, matricule, poste..." />
              </div>
              <select class="form-select form-select-sm" id="empStatusFilter" style="width: 165px;">
                <option value="all">Tous les statuts</option>
                <option value="active">Actifs</option>
                <option value="suspended">Suspendus</option>
                <option value="terminated">Sortis</option>
              </select>
            </div>
            ${
              canManage
                ? `<button type="button" class="btn btn-navy btn-sm" id="btnAddEmployee">
                     <i class="bi bi-person-plus me-1"></i> Nouvel employé
                   </button>`
                : ''
            }
          </div>
          <div class="table-responsive" id="employeesTableContainer"></div>
        </div>
      </div>

      <!-- ONGLET 2 : PRÉSENCES -->
      <div class="tab-pane fade" id="paneAttendances" role="tabpanel">
        <div class="ibms-card">
          <div class="ibms-card-header">
            <div class="d-flex flex-wrap align-items-center gap-2">
              <label for="attendanceDatePicker" class="small fw-semibold mb-0">Date de pointage :</label>
              <input type="date" class="form-control form-control-sm" id="attendanceDatePicker" value="${todayStr}" style="width: 175px;" />
            </div>
            <div id="attendanceSummaryBadges" class="d-flex gap-2 small"></div>
          </div>
          <div class="table-responsive" id="attendanceTableContainer"></div>
        </div>
      </div>
    </div>
  `;

  let currentEmployees = [];

  async function refreshEmployees() {
    try {
      const search = document.getElementById('empSearchInput').value;
      const status = document.getElementById('empStatusFilter').value;
      currentEmployees = await listEmployees({ search, status });

      const tableBox = document.getElementById('employeesTableContainer');
      if (currentEmployees.length === 0) {
        tableBox.innerHTML = renderEmptyState(
          'bi-person-x',
          'Aucun employé trouvé',
          'Ajoutez un employé ou modifiez vos critères de recherche.'
        );
        return;
      }

      tableBox.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Matricule</th>
              <th>Nom complet</th>
              <th>Poste / Département</th>
              <th>Contact</th>
              <th>Salaire de base</th>
              <th>Embauche</th>
              <th>Statut</th>
              ${canManage ? '<th class="text-end">Actions</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${currentEmployees
              .map(
                (emp) => `
              <tr>
                <td class="fw-semibold">${escapeHtml(emp.employee_code)}</td>
                <td class="fw-bold text-dark">${escapeHtml(emp.full_name)}</td>
                <td>
                  <div>${escapeHtml(emp.job_title)}</div>
                  <div class="text-muted small">${escapeHtml(emp.department || '—')}</div>
                </td>
                <td class="small">
                  <div>${escapeHtml(emp.phone || '—')}</div>
                  <div class="text-muted">${escapeHtml(emp.email || '')}</div>
                </td>
                <td class="fw-semibold">${formatNativeMoney(emp.base_salary, emp.salary_currency)}</td>
                <td class="small text-muted">${formatDate(emp.hire_date)}</td>
                <td>${getEmployeeStatusBadge(emp.status)}</td>
                ${
                  canManage
                    ? `<td class="text-end">
                         <button type="button" class="btn btn-sm btn-outline-primary btn-edit-emp" data-id="${emp.id}" title="Modifier">
                           <i class="bi bi-pencil"></i>
                         </button>
                       </td>`
                    : ''
                }
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;

      tableBox.querySelectorAll('.btn-edit-emp').forEach((btn) => {
        btn.addEventListener('click', () => {
          const found = currentEmployees.find((item) => item.id === btn.dataset.id);
          if (found) openEmployeeModal(found, refreshEmployees);
        });
      });
    } catch (err) {
      handleError(err, 'Employés');
    }
  }

  async function refreshAttendances() {
    try {
      const dateVal = document.getElementById('attendanceDatePicker').value || todayStr;
      const rows = await listAttendancesByDate(dateVal);

      const presentCount = rows.filter((r) => r.attendance?.status === 'present').length;
      const lateCount = rows.filter((r) => r.attendance?.status === 'late').length;
      const absentCount = rows.filter((r) => r.attendance?.status === 'absent').length;

      document.getElementById('attendanceSummaryBadges').innerHTML = `
        <span class="badge badge-soft-success">Présents : ${presentCount}</span>
        <span class="badge badge-soft-warning">Retards : ${lateCount}</span>
        <span class="badge badge-soft-danger">Absents : ${absentCount}</span>
      `;

      const box = document.getElementById('attendanceTableContainer');
      if (rows.length === 0) {
        box.innerHTML = renderEmptyState(
          'bi-calendar-x',
          'Aucun employé actif',
          'Ajoutez d\'abord des employés actifs pour enregistrer les présences.'
        );
        return;
      }

      box.innerHTML = `
        <table class="table ibms-table mb-0">
          <thead>
            <tr>
              <th>Employé</th>
              <th>Poste</th>
              <th>Statut du jour</th>
              <th>Arrivée / Départ</th>
              <th>Notes</th>
              ${canManage ? '<th class="text-end">Pointer</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${rows
              .map(
                ({ employee, attendance }) => `
              <tr>
                <td>
                  <div class="fw-bold text-dark">${escapeHtml(employee.full_name)}</div>
                  <div class="text-muted small">${escapeHtml(employee.employee_code)}</div>
                </td>
                <td class="small">${escapeHtml(employee.job_title)}</td>
                <td>${getAttendanceStatusBadge(attendance?.status)}</td>
                <td class="small text-muted">
                  ${attendance?.check_in_time ? escapeHtml(attendance.check_in_time.slice(0, 5)) : '—'}
                  /
                  ${attendance?.check_out_time ? escapeHtml(attendance.check_out_time.slice(0, 5)) : '—'}
                </td>
                <td class="small text-muted">${escapeHtml(attendance?.notes || '—')}</td>
                ${
                  canManage
                    ? `<td class="text-end">
                         <button type="button" class="btn btn-sm btn-outline-dark btn-point-att" data-emp-id="${employee.id}">
                           <i class="bi bi-check2-square me-1"></i> Pointer
                         </button>
                       </td>`
                    : ''
                }
              </tr>
            `
              )
              .join('')}
          </tbody>
        </table>
      `;

      box.querySelectorAll('.btn-point-att').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entry = rows.find((r) => r.employee.id === btn.dataset.empId);
          if (entry) {
            openAttendanceModal(entry.employee, entry.attendance, dateVal, refreshAttendances);
          }
        });
      });
    } catch (err) {
      handleError(err, 'Présences');
    }
  }

  document.getElementById('empSearchInput').addEventListener('input', refreshEmployees);
  document.getElementById('empStatusFilter').addEventListener('change', refreshEmployees);
  document.getElementById('attendanceDatePicker').addEventListener('change', refreshAttendances);
  document.getElementById('tabAttendances').addEventListener('shown.bs.tab', refreshAttendances);

  document.getElementById('btnAddEmployee')?.addEventListener('click', () => {
    openEmployeeModal(null, refreshEmployees);
  });

  await refreshEmployees();
}