const db = require('../config/db');

const EXCLUDED_LOOKUP_TYPES = ['SERVITUDE_TYPE', 'ORGANIZATION_TYPE', 'LAND_USE'];

const DEFAULT_LOOKUPS = [
  {
    typeName: 'ACQUISITION_TYPE',
    description: 'Types of property acquisition',
    values: [
      { code: 'INHERITANCE', value: 'Inheritance' },
      { code: 'SALE', value: 'Sale' },
      { code: 'GIFT', value: 'Gift' },
      { code: 'GOVERNMENT_ALLOCATION', value: 'Government Allocation' },
      { code: 'COURT_DECISION', value: 'Court Decision' },
      { code: 'EXCHANGE', value: 'Exchange' },
      { code: 'DONATION', value: 'Donation' },
      { code: 'OTHER', value: 'Other' }
    ]
  },
  {
    typeName: 'APPLICATION_TYPE',
    description: 'Types of cadastre & registration applications',
    values: [
      { code: 'FIRST_REGISTRATION', value: 'First Registration' },
      { code: 'SUBSEQUENT_REGISTRATION', value: 'Subsequent Registration' },
      { code: 'PARCEL_RESIZE', value: 'Parcel Resize' },
      { code: 'INFORMATION_PROVISION', value: 'Information Provision' },
      { code: 'TRANSFER_OF_RIGHT', value: 'Transfer of Right' },
      { code: 'MODIFY_PARTY', value: 'Modify Party' },
      { code: 'MODIFY_RRR', value: 'Modify RRR' },
      { code: 'EASEMENT_REGISTRATION', value: 'Easement Registration' },
      { code: 'BUILD_NEW_FEATURE', value: 'Build New Feature' },
      { code: 'CHANGE_LAND_USE', value: 'Change Land Use' },
      { code: 'CORRECTION_RRR', value: 'Correction RRR' },
      { code: 'CORRECTION_PARTY', value: 'Correction Party' },
      { code: 'PARCEL_INFO_UPDATING', value: 'Parcel Info Updating' }
    ]
  },
  {
    typeName: 'DOCUMENT_TYPE',
    description: 'Document types',
    values: [
      { code: 'TITLE_CERTIFICATE', value: 'Title Certificate' },
      { code: 'KEBELE_IDENTIFICATION', value: 'Kebele Identification' },
      { code: 'KEBELE_ID', value: 'Kebele ID' },
      { code: 'DRIVING_LICENSE', value: 'Driving License' },
      { code: 'PASSPORT', value: 'Passport' },
      { code: 'ASSIGNMENT_OF_SHARE_CONTRACT', value: 'Assignment of Share Contract' },
      { code: 'SALES_AGREEMENT', value: 'Sales Agreement' },
      { code: 'SALE_CONTRACT', value: 'Sale Contract' },
      { code: 'POWER_OF_ATTORNEY', value: 'Power of Attorney' },
      { code: 'SITE_PLAN', value: 'Site Plan' },
      { code: 'COURT_ORDER', value: 'Court Order' },
      { code: 'MARRIAGE_CERTIFICATE', value: 'Marriage Certificate' },
      { code: 'TAX_CLEARANCE_CERTIFICATE', value: 'Tax Clearance Certificate' }
    ]
  },
  {
    typeName: 'TRANSACTION_TYPE',
    description: 'Types of registration and spatial transactions',
    values: [
      { code: 'REGISTRATION_OF_LEASEHOLD', value: 'Registration of Leasehold' },
      { code: 'REGISTRATION_OF_OLD_POSSESSION', value: 'Registration of Old Possession' },
      { code: 'REGISTRATION_OF_URBAN_FARM', value: 'Registration of Urban Farm' },
      { code: 'REGISTRATION_OF_LANDHOLDING_NO_USERIGHT', value: 'Registration of Landholding Without Use Right' },
      { code: 'MORTGAGE_REGISTRATION', value: 'Mortgage Registration' },
      { code: 'MORTGAGE_CANCELLATION', value: 'Mortgage Cancellation' },
      { code: 'COURT_INJUNCTION_REGISTRATION', value: 'Court Injunction Registration' },
      { code: 'COURT_INJUNCTION_CANCELLATION', value: 'Court Injunction Cancellation' },
      { code: 'GENERAL_RESTRICTION_REGISTRATION', value: 'General Restriction Registration' },
      { code: 'GENERAL_RESTRICTION_CANCELLATION', value: 'General Restriction Cancellation' },
      { code: 'GENERAL_RESPONSIBILITY_REGISTRATION', value: 'General Responsibility Registration' },
      { code: 'GENERAL_RESPONSIBILITY_CANCELLATION', value: 'General Responsibility Cancellation' },
      { code: 'PARCEL_SPLIT', value: 'Parcel Split' },
      { code: 'PARCEL_MERGE', value: 'Parcel Merge' },
      { code: 'PARCEL_BOUNDARY_CHANGE', value: 'Parcel Boundary Change' },
      { code: 'MODIFY_REGISTERED_PARTY', value: 'Modify Registered Party' },
      { code: 'TRANSFER_PUBLIC_TO_PRIVATE', value: 'Transfer Public to Private' },
      { code: 'TRANSFER_PRIVATE_TO_PUBLIC', value: 'Transfer Private to Public' },
      { code: 'TRANSFER_PRIVATE_TO_PRIVATE', value: 'Transfer Private to Private' },
      { code: 'PRINT_REGISTRATION_EXTRACT', value: 'Print Registration Extract' },
      { code: 'PRINT_CADASTRAL_EXTRACT', value: 'Print Cadastral Extract' },
      { code: 'PRINT_NEW_TITLE', value: 'Print New Title' },
      { code: 'REPLACE_DAMAGED_TITLE', value: 'Replace Damaged Title' },
      { code: 'REPLACE_LOST_TITLE', value: 'Replace Lost Title' },
      { code: 'MODIFY_REGISTERED_INJUNCTION', value: 'Modify Registered Injunction' },
      { code: 'MODIFY_REGISTERED_RIGHT', value: 'Modify Registered Right' },
      { code: 'MODIFY_REGISTERED_MORTGAGE', value: 'Modify Registered Mortgage' },
      { code: 'REGISTER_SERVITUDE', value: 'Register Servitude' },
      { code: 'CREATE_BUILDING', value: 'Create Building' },
      { code: 'CREATE_CORNER_POINT', value: 'Create Corner Point' },
      { code: 'CREATE_BOUNDARY_LINE', value: 'Create Boundary Line' },
      { code: 'CHANGE_LAND_USE', value: 'Change Land Use' },
      { code: 'CORRECTION_REGISTERED_RIGHT', value: 'Correction Registered Right' },
      { code: 'CORRECTION_REGISTERED_INJUNCTION', value: 'Correction Registered Injunction' },
      { code: 'CORRECTION_REGISTERED_MORTGAGE', value: 'Correction Registered Mortgage' },
      { code: 'CORRECTION_REGISTERED_PARTY', value: 'Correction Registered Party' },
      { code: 'PARCEL_INFO_UPDATE', value: 'Parcel Info Update' }
    ]
  }
];

let lookupBootstrapPromise = null;

async function ensureDefaultLookups() {
  if (!lookupBootstrapPromise) {
    lookupBootstrapPromise = (async () => {
      await db.query(
        'DELETE FROM lookup_types WHERE type_name = ANY($1::varchar[])',
        [EXCLUDED_LOOKUP_TYPES]
      );

      for (const item of DEFAULT_LOOKUPS) {
        const insertedType = await db.query(
          `INSERT INTO lookup_types (type_name, description)
           VALUES ($1, $2)
           ON CONFLICT (type_name) DO NOTHING
           RETURNING id`,
          [item.typeName, item.description]
        );

        let typeId = insertedType.rows[0]?.id;
        let shouldSeedValues = Boolean(typeId);

        if (!typeId) {
          const existingType = await db.query(
            'SELECT id FROM lookup_types WHERE type_name = $1',
            [item.typeName]
          );
          typeId = existingType.rows[0]?.id;
        }

        if (typeId && shouldSeedValues) {
          for (const v of item.values) {
            await db.query(
              `INSERT INTO lookup_values (lookup_type_id, code, value)
               VALUES ($1, $2, $3)
               ON CONFLICT (lookup_type_id, code) DO NOTHING`,
              [typeId, v.code, v.value]
            );
          }
        }
      }
    })().catch((err) => {
      lookupBootstrapPromise = null;
      throw err;
    });
  }
  return lookupBootstrapPromise;
}

exports.DEFAULT_LOOKUPS = DEFAULT_LOOKUPS;
exports.EXCLUDED_LOOKUP_TYPES = EXCLUDED_LOOKUP_TYPES;

exports.getTypes = async (req, res, next) => {
  try {
    await ensureDefaultLookups();
    const result = await db.query(`
      SELECT lt.*, COUNT(lv.id)::int AS value_count
      FROM lookup_types lt
      LEFT JOIN lookup_values lv ON lv.lookup_type_id = lt.id
      WHERE lt.type_name <> ALL($1::varchar[])
      GROUP BY lt.id
      ORDER BY lt.type_name
    `, [EXCLUDED_LOOKUP_TYPES]);
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.getValues = async (req, res, next) => {
  try {
    const { typeId } = req.params;
    const result = await db.query('SELECT * FROM lookup_values WHERE lookup_type_id=$1 ORDER BY value', [typeId]);
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.addValue = async (req, res, next) => {
  try {
    const { lookup_type_id, code, value } = req.body;
    const trimmedCode = String(code || '').trim();
    const trimmedValue = String(value || '').trim();
    if (!lookup_type_id || !trimmedCode || !trimmedValue) {
      return res.status(400).json({ message: 'Lookup type, code, and display value are required' });
    }
    const result = await db.query(
      'INSERT INTO lookup_values (lookup_type_id, code, value) VALUES ($1,$2,$3) RETURNING *',
      [lookup_type_id, trimmedCode, trimmedValue]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A lookup value with this code already exists for this type' });
    }
    next(err);
  }
};

exports.updateValue = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { code, value, is_active } = req.body;
    const trimmedCode = code !== undefined ? String(code).trim() : null;
    const trimmedValue = value !== undefined ? String(value).trim() : null;
    const result = await db.query(
      `UPDATE lookup_values
       SET code = COALESCE($1, code),
           value = COALESCE($2, value),
           is_active = COALESCE($3, is_active)
       WHERE id=$4 RETURNING *`,
      [trimmedCode, trimmedValue, is_active !== undefined ? is_active : null, id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Lookup value not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'A lookup value with this code already exists for this type' });
    }
    next(err);
  }
};

exports.deleteValue = async (req, res, next) => {
  try {
    await db.query('DELETE FROM lookup_values WHERE id=$1', [req.params.id]);
    res.json({ message: 'Lookup value deleted' });
  } catch (err) { next(err); }
};

// Required Documents
exports.getRequiredDocuments = async (req, res, next) => {
  try {
    const { applicationType } = req.query;
    let query = 'SELECT * FROM required_documents';
    const params = [];
    if (applicationType) { query += ' WHERE application_type=$1'; params.push(applicationType); }
    query += ' ORDER BY document_type';
    const result = await db.query(query, params);
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.addRequiredDocument = async (req, res, next) => {
  try {
    const { application_type, document_type, document_category, is_mandatory } = req.body;
    const trimmedDocType = String(document_type || '').trim();
    if (!application_type || !trimmedDocType || !document_category) {
      return res.status(400).json({ message: 'Application type, document type, and category are required' });
    }
    const result = await db.query(
      'INSERT INTO required_documents (application_type, document_type, document_category, is_mandatory) VALUES ($1,$2,$3,$4) RETURNING *',
      [application_type, trimmedDocType, document_category, is_mandatory !== undefined ? Boolean(is_mandatory) : true]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'This document type is already configured for the selected application type' });
    }
    next(err);
  }
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

exports.updateRequiredDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Required document not found' });
    }

    const { application_type, document_type, document_category, is_mandatory } = req.body;
    const trimmedDocType = document_type !== undefined ? String(document_type).trim() : null;
    if (document_type !== undefined && !trimmedDocType) {
      return res.status(400).json({ message: 'Document type cannot be empty' });
    }

    const result = await db.query(
      `UPDATE required_documents
       SET application_type = COALESCE($1, application_type),
           document_type = COALESCE($2, document_type),
           document_category = COALESCE($3, document_category),
           is_mandatory = COALESCE($4, is_mandatory)
       WHERE id = $5
       RETURNING *`,
      [
        application_type || null,
        trimmedDocType,
        document_category || null,
        is_mandatory !== undefined ? Boolean(is_mandatory) : null,
        id,
      ]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Required document not found' });
    }
    res.json(result.rows[0]);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'This document type is already configured for the selected application type' });
    }
    next(err);
  }
};

exports.deleteRequiredDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_REGEX.test(id)) {
      return res.status(404).json({ message: 'Required document not found' });
    }

    const result = await db.query('DELETE FROM required_documents WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Required document not found' });
    }

    res.json({ message: 'Required document deleted successfully' });
  } catch (err) { next(err); }
};

// Business Rules
exports.getBusinessRules = async (req, res, next) => {
  try {
    const result = await db.query('SELECT * FROM business_rules WHERE is_active=TRUE ORDER BY rule_name');
    res.json(result.rows);
  } catch (err) { next(err); }
};

exports.addBusinessRule = async (req, res, next) => {
  try {
    const { rule_name, land_use, min_parcel_size_sqm, max_parcel_size_sqm, min_lease_period_years, max_lease_period_years } = req.body;
    const result = await db.query(
      `INSERT INTO business_rules (rule_name, land_use, min_parcel_size_sqm, max_parcel_size_sqm, min_lease_period_years, max_lease_period_years)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [rule_name, land_use, min_parcel_size_sqm, max_parcel_size_sqm, min_lease_period_years, max_lease_period_years]
    );
    res.status(201).json(result.rows[0]);
  } catch (err) { next(err); }
};