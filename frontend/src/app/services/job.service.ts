import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, BehaviorSubject, of } from 'rxjs';
import { catchError, tap, map } from 'rxjs/operators';
import { InspectionJob, InspectionType, ApiResponse, FieldConfig, INSPECTION_METADATA, DepartmentMetadata } from '../models/job.model';

@Injectable({
  providedIn: 'root'
})
export class JobService {
  private readonly apiUrl = 'https://192.168.5.157:8000/api';
  private readonly storageKey = 'verisure_jobs_json';
  private jobsSubject = new BehaviorSubject<InspectionJob[]>([]);
  public jobs$ = this.jobsSubject.asObservable();

  constructor(private http: HttpClient) {
    this.loadInitialJobs();
  }

  /**
   * Load jobs from localStorage immediately, then refresh from backend API.
   */
  public loadInitialJobs(): void {
    const localJobs = this.getLocalJobs();
    this.jobsSubject.next(localJobs);

    this.fetchBackendJobs().subscribe(backendJobs => {
      if (backendJobs && backendJobs.length > 0) {
        // Merge without duplicates (favoring newest)
        const jobMap = new Map<string, InspectionJob>();
        [...localJobs, ...backendJobs].forEach(job => {
          if (job.jobNo) {
            jobMap.set(job.jobNo, job);
          }
        });
        const merged = Array.from(jobMap.values());
        this.saveLocalJobs(merged);
        this.jobsSubject.next(merged);
      }
    });
  }

  /**
   * Fetch complete dynamic configuration from config.json:
   * Dynamic inspection types, their dynamic fields, and department metadata.
   */
  public getAppConfig(): Observable<{
    inspectionTypes: string[];
    fields: FieldConfig[];
    metadata: Record<string, DepartmentMetadata>;
  }> {
    return this.http.get<any>('assets/config.json').pipe(
      map(res => this.parseAppConfig(res)),
      catchError(err => {
        console.warn('Could not load assets/config.json, trying config.json', err);
        return this.http.get<any>('config.json').pipe(
          map(res => this.parseAppConfig(res)),
          catchError(err2 => {
            console.error('Failed to load config.json', err2);
            return of({
              inspectionTypes: [
                'Manufacturing QC',
                'Equipment Maintenance',
                'Marine Survey',
                'Wind Turbine',
                'Material Receipt'
              ],
              fields: [],
              metadata: { ...INSPECTION_METADATA }
            });
          })
        );
      })
    );
  }

  /**
   * Fetch additional field definitions from config.json.
   */
  public getFieldConfigs(): Observable<FieldConfig[]> {
    return this.getAppConfig().pipe(map(cfg => cfg.fields));
  }

  private parseAppConfig(res: any): {
    inspectionTypes: string[];
    fields: FieldConfig[];
    metadata: Record<string, DepartmentMetadata>;
  } {
    const inspectionTypes: string[] = [];
    const fields: FieldConfig[] = [];
    const metadata: Record<string, DepartmentMetadata> = { ...INSPECTION_METADATA };

    if (!res || typeof res !== 'object') {
      return {
        inspectionTypes: Object.keys(INSPECTION_METADATA),
        fields: [],
        metadata
      };
    }

    // 1. Explicit inspectionTypes list
    if (Array.isArray(res.inspectionTypes)) {
      res.inspectionTypes.forEach((t: any) => {
        const typeName = typeof t === 'string' ? t : t?.name;
        if (typeName && !inspectionTypes.includes(typeName)) {
          inspectionTypes.push(typeName);
        }
      });
    }

    // 2. Discover inspection types and fields from config keys
    for (const [key, value] of Object.entries(res)) {
      if (['inspectionTypes', 'common', 'all', 'fields', 'additionalFields'].includes(key)) {
        continue;
      }

      if (!inspectionTypes.includes(key)) {
        inspectionTypes.push(key);
      }

      const safeKey = key.replace(/\s+/g, '_');
      if (Array.isArray(value)) {
        value.forEach((field: any) => {
          if (field && typeof field === 'object') {
            fields.push({
              ...field,
              inspectionType: field.inspectionType || key
            });
          }
        });
        if (!metadata[key]) {
          metadata[key] = {
            departmentId: inspectionTypes.length + 1,
            departmentName: key,
            departmentCode: key.charAt(0).toUpperCase(),
            templateName: `${safeKey}_Template_v1`,
            qapFilePath: `/qap/templates/${safeKey.toLowerCase()}_qap.pdf`
          };
        }
      } else if (value && typeof value === 'object') {
        const item = value as any;
        metadata[key] = {
          departmentId: item.departmentId ?? (inspectionTypes.length + 1),
          departmentName: item.departmentName || key,
          departmentCode: item.departmentCode || key.charAt(0).toUpperCase(),
          templateName: item.templateName || `${safeKey}_Template_v1`,
          qapFilePath: item.qapFilePath || `/qap/templates/${safeKey.toLowerCase()}_qap.pdf`
        };
        if (Array.isArray(item.fields)) {
          item.fields.forEach((field: any) => {
            if (field && typeof field === 'object') {
              fields.push({
                ...field,
                inspectionType: field.inspectionType || key
              });
            }
          });
        }
      }
    }

    if (inspectionTypes.length === 0) {
      inspectionTypes.push(...Object.keys(INSPECTION_METADATA));
    }

    return { inspectionTypes, fields, metadata };
  }

  /**
   * Fetch saved ERP jobs from backend API.
   */
    public fetchBackendJobs(): Observable<InspectionJob[]> {
    return this.http.get<InspectionJob[]>(
      `${this.apiUrl}/jobs`
    ).pipe(
      catchError(err => {
        console.error('Backend GET error:', err);
        return of([] as InspectionJob[]);
      })
    );
  }

  /**
   * Save a job both to the backend and to localStorage.
   */
  public saveJob(job: InspectionJob): Observable<ApiResponse> {

    job.created_at = job.created_at || new Date().toISOString();
    job.source = job.source || 'VERISURE_ANGULAR17_FORM';

    // Save locally
    const currentJobs = this.jobsSubject.value;

    const updated = [
      job,
      ...currentJobs.filter(j => j.jobNo !== job.jobNo)
    ];

    this.saveLocalJobs(updated);
    this.saveLocalInspection(job);
    this.jobsSubject.next(updated);

    // Send to FastAPI backend
    return this.http.post<ApiResponse>(
      `${this.apiUrl}/jobs`,
      job
    ).pipe(
      catchError(err => {
        console.error('Backend POST error:', err);

        return of({
          status: 'saved_locally',
          job_no: job.jobNo,
          total_jobs: updated.length
        });
      })
    );
  }

  public getLocalJobs(): InspectionJob[] {
    try {
      const stored = localStorage.getItem(this.storageKey);
      return stored ? JSON.parse(stored) : [];
    } catch {
      return [];
    }
  }

  private saveLocalJobs(jobs: InspectionJob[]): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(jobs, null, 2));
    } catch (e) {
      console.error('Failed to write to localStorage', e);
    }
  }

  public saveLocalInspection(inspection: InspectionJob): void {
    try {
      localStorage.setItem('verisure_inspection_json', JSON.stringify(inspection, null, 2));
    } catch (e) {
      console.error('Failed to write inspection to localStorage', e);
    }
  }

  public getLocalInspection(): InspectionJob | null {
    try {
      const stored = localStorage.getItem('verisure_inspection_json');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  }

  /**
   * Returns simulated ERP data for the given inspection type.
   */
  public getErpMockData(type: InspectionType): Partial<InspectionJob> {
    const today = new Date().toISOString().split('T')[0];
    const futureDate = new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];
    const randNum = Math.floor(1000 + Math.random() * 9000);
    const meta = INSPECTION_METADATA[type];

    const baseMeta = {
      departmentId: meta?.departmentId,
      department_id: meta?.departmentId,
      departmentName: meta?.departmentName,
      department_name: meta?.departmentName,
      departmentCode: meta?.departmentCode,
      templateName: meta?.templateName,
      template_name: meta?.templateName,
      qapFilePath: meta?.qapFilePath,
      qap_file_path: meta?.qapFilePath
    };

    const mocks: Record<InspectionType, Partial<InspectionJob>> = {
      'Manufacturing QC': {
        ...baseMeta,
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: 'Automotive Transmission Planetary Gearset Audit',
        inspectionAgency: 'VeriSure In-House QA',
        inspectionType: 'Manufacturing QC',
        inspectionStartDate: today,
        remarks: 'Case hardening depth and flank tooth roughness Ra < 0.4µm.',
        inspectionStage: 'Stage 1',
        level: 'Level 1',
        lotNo: 'LOT-GRS-310',
        partNo: 'PN-PG-8104',
        partDescription: 'Heat-Treated Planetary Sun & Ring Gearset',
        factoryLocation: 'Banglore'
      },
      'Equipment Maintenance': {
        ...baseMeta,
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: '5-Axis CNC Milling Center Spindle Overhaul',
        inspectionAgency: 'TUV Rheinland',
        inspectionType: 'Equipment Maintenance',
        inspectionStartDate: today,
        remarks: 'Harmonic vibration check on dynamic spindle bearings.',
        inspectionStage: 'Stage 2',
        level: 'Level 2',
        equipmentName: 'DMG Mori 5-Axis Mill (MC-04)',
        serialNo: 'SN-DMG-54019-B',
        defectDescription: 'Spindle harmonic vibration exceeding ISO threshold (4.2 mm/s).',
        maintenanceType: 'Repair'
      },
      'Marine Survey': {
        ...baseMeta,
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: 'Bulk Carrier Hull Integrity and Bilge Piping Survey',
        inspectionAgency: 'Bureau Veritas',
        inspectionType: 'Marine Survey',
        inspectionStartDate: today,
        remarks: 'Ultrasonic thickness gauge testing on forward ballast plating.',
        inspectionStage: 'Stage 1',
        level: 'Level 1',
        vesselName: 'MV Pacific Explorer',
        surveyType: 'Annual Survey',
        surveyNo: `SRV-MAR-2026-0${Math.floor(10 + Math.random() * 89)}`,
        surveyDateEnd: futureDate,
        surveyLocation: 'Port of Rotterdam Drydock Berth 4',
        surveyorName: 'Capt. E. Henderson, CMarEng'
      },
      'Wind Turbine': {
        ...baseMeta,
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: 'Offshore Wind Turbine 8MW Nacelle Diagnostic',
        inspectionAgency: 'DNV GL',
        inspectionType: 'Wind Turbine',
        inspectionStartDate: today,
        remarks: 'Borescope inspection of high-speed planetary stage bearings.',
        inspectionStage: 'Stage 2',
        level: 'Level 2',
        turbineId: `WTG-OFF-B${Math.floor(10 + Math.random() * 20)}-3`,
        turbineLocation: 'North Sea Array Sector 3 (Lat 54.21N, Long 6.44E)'
      },
      'Material Receipt': {
        ...baseMeta,
        jobNo: `ERP-JOB-2026-${randNum}`,
        jobDescription: 'Inbound Aerospace Titanium Ingot Ingress Inspection',
        inspectionAgency: "Lloyd's Register",
        inspectionType: 'Material Receipt',
        inspectionStartDate: today,
        remarks: 'Spectrometer composition analysis against Mill Test Certificate.',
        inspectionStage: 'Stage 3',
        level: 'Level 3',
        supplierName: 'Apex Titanium Metallurgy Corp.',
        purchaseOrder: `PO-2026-TIT-${Math.floor(10000 + Math.random() * 89999)}`
      }
    };

    return mocks[type] || {};
  }
}
