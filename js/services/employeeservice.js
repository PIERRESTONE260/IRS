// ============================================================================
// IBMS - Service Employés & Présences (Supabase PostgreSQL)
// ============================================================================
import { supabase } from '../core/supabaseClient.js';
import { appState } from '../core/state.js';

export async function listEmployees({ search = '', status = 'all' } = {}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  let query = supabase
    .from('employees')
    .select('*')
    .eq('company_id', companyId)
    .order('created_at', { ascending: false });

  if (status && status !== 'all') {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) throw new Error('Erreur chargement employés : ' + error.message);

  const term = search.trim().toLowerCase();
  if (!term) return data || [];

  return (data || []).filter(
    (emp) =>
      emp.full_name?.toLowerCase().includes(term) ||
      emp.employee_code?.toLowerCase().includes(term) ||
      emp.job_title?.toLowerCase().includes(term) ||
      (emp.department && emp.department.toLowerCase().includes(term)) ||
      (emp.phone && emp.phone.toLowerCase().includes(term))
  );
}

export async function createEmployee(payload) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const insertData = {
    company_id: companyId,
    employee_code: payload.employee_code.trim().toUpperCase(),
    full_name: payload.full_name.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    phone: payload.phone ? payload.phone.trim() : null,
    department: payload.department ? payload.department.trim() : null,
    job_title: payload.job_title.trim(),
    hire_date: payload.hire_date || new Date().toISOString().slice(0, 10),
    base_salary: Number(payload.base_salary) || 0,
    salary_currency: payload.salary_currency === 'CDF' ? 'CDF' : 'USD',
    status: payload.status || 'active',
    created_by: appState.user?.id || null,
  };

  const { data, error } = await supabase
    .from('employees')
    .insert(insertData)
    .select()
    .single();

  if (error) throw new Error('Création employé impossible : ' + error.message);
  return data;
}

export async function updateEmployee(employeeId, payload) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const updateData = {
    employee_code: payload.employee_code.trim().toUpperCase(),
    full_name: payload.full_name.trim(),
    email: payload.email ? payload.email.trim().toLowerCase() : null,
    phone: payload.phone ? payload.phone.trim() : null,
    department: payload.department ? payload.department.trim() : null,
    job_title: payload.job_title.trim(),
    hire_date: payload.hire_date,
    base_salary: Number(payload.base_salary) || 0,
    salary_currency: payload.salary_currency === 'CDF' ? 'CDF' : 'USD',
    status: payload.status,
  };

  const { data, error } = await supabase
    .from('employees')
    .update(updateData)
    .eq('id', employeeId)
    .eq('company_id', companyId)
    .select()
    .single();

  if (error) throw new Error('Mise à jour employé impossible : ' + error.message);
  return data;
}

export async function listAttendancesByDate(attendanceDate) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const targetDate = attendanceDate || new Date().toISOString().slice(0, 10);

  const [{ data: employees, error: empErr }, { data: attendances, error: attErr }] =
    await Promise.all([
      supabase
        .from('employees')
        .select('id, employee_code, full_name, job_title, department, status')
        .eq('company_id', companyId)
        .eq('status', 'active')
        .order('full_name', { ascending: true }),
      supabase
        .from('attendances')
        .select('*')
        .eq('company_id', companyId)
        .eq('attendance_date', targetDate),
    ]);

  if (empErr) throw new Error('Erreur chargement employés actifs : ' + empErr.message);
  if (attErr) throw new Error('Erreur chargement présences : ' + attErr.message);

  const attByEmpId = new Map((attendances || []).map((a) => [a.employee_id, a]));

  return (employees || []).map((emp) => {
    const att = attByEmpId.get(emp.id) || null;
    return {
      employee: emp,
      attendance: att,
    };
  });
}

export async function saveAttendanceRecord({
  employeeId,
  attendanceDate,
  status,
  checkInTime = null,
  checkOutTime = null,
  notes = null,
}) {
  const companyId = appState.company?.id;
  if (!companyId) throw new Error('Entreprise non identifiée.');

  const record = {
    company_id: companyId,
    employee_id: employeeId,
    attendance_date: attendanceDate,
    status,
    check_in_time: checkInTime || null,
    check_out_time: checkOutTime || null,
    notes: notes ? notes.trim() : null,
    recorded_by: appState.user?.id || null,
  };

  const { data, error } = await supabase
    .from('attendances')
    .upsert(record, { onConflict: 'company_id,employee_id,attendance_date' })
    .select()
    .single();

  if (error) throw new Error('Enregistrement de présence impossible : ' + error.message);
  return data;
}