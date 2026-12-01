// Catalog Product Modal Component (Insurance & Investments)
// Handles the shared product fields plus the vertical-specific details sub-form.
// Media/documents/options management only shows once the product exists (needs a product_id).
const { useState, useEffect } = React;

window.CatalogProductModal = function CatalogProductModal({ product, partners, onClose, onSave }) {
    const isEdit = !!product;
    const existingDetails = product?.details || {};

    const [formData, setFormData] = useState({
        partner_id: product?.partner_id || (partners[0]?.id ?? ''),
        underwriter_partner_id: product?.underwriter_partner_id || '',
        vertical: product?.vertical || 'insurance',
        title: product?.title || '',
        description: product?.description || '',
        active: product?.active ?? true,

        // Name for this product's own details, which is always the
        // implicit first option on the storefront -- same idea as a
        // variant's own label. Blank falls back to "Option 1".
        option_label: existingDetails.option_label || '',

        // payment details
        payment_method: product?.payment_details?.method || 'paybill',
        payment_identifier: product?.payment_details?.identifier || '',

        // insurance details
        category: existingDetails.category || 'health',
        // Sub-type within category (e.g. vehicle's Third Party/Comprehensive)
        // -- optional, options depend on category (window.INSURANCE_COVERAGE_TYPES).
        coverage_type: existingDetails.coverage_type || '',
        indicative_premium: existingDetails.indicative_premium ?? '',
        // No forced default -- a product sold in bands that are
        // themselves the period (e.g. 12/6/3-month covers) has no single
        // frequency that makes sense, so it's left blank ("N/A") rather
        // than silently defaulting to Monthly.
        premium_frequency: existingDetails.premium_frequency || '',
        requires_quote: existingDetails.requires_quote || false,

        // investment details
        fund_type: existingDetails.fund_type || 'mmf',
        risk_level: existingDetails.risk_level || 'low',
        management_fee: existingDetails.management_fee ?? '',
        inception_date: existingDetails.inception_date || '',
        custodian: existingDetails.custodian || '',
        performance_as_of: existingDetails.performance_as_of || ''
    });

    const [keyFeatures, setKeyFeatures] = useState(
        existingDetails.key_features && existingDetails.key_features.length ? existingDetails.key_features : [{ title: '', description: '' }]
    );

    // Topline figures: admin-defined named numbers (Cancer Cover, Last Expense
    // Cover, 1-Year Return, whatever applies) -- replaces the old single
    // cover_amount / indicative_return_rate / minimum_investment / return_1y /
    // return_3y fields, since different products need different, differently
    // labeled headline figures. Seeded from those legacy fields when a product
    // predates this feature, so nothing old looks empty.
    const [toplineFigures, setToplineFigures] = useState(() => {
        if (existingDetails.topline_figures && existingDetails.topline_figures.length) {
            return existingDetails.topline_figures.map(f => ({ label: f.label || '', value: f.value ?? '', unit: f.unit || '' }));
        }
        const seeded = [];
        if ((product?.vertical || 'insurance') === 'insurance') {
            if (existingDetails.cover_amount) seeded.push({ label: 'Cover Amount', value: existingDetails.cover_amount, unit: 'KES' });
        } else {
            if (existingDetails.indicative_return_rate) seeded.push({ label: 'Indicative Return', value: existingDetails.indicative_return_rate, unit: '%' });
            if (existingDetails.minimum_investment) seeded.push({ label: 'Minimum Investment', value: existingDetails.minimum_investment, unit: 'KES' });
            if (existingDetails.return_1y) seeded.push({ label: '1-Year Return', value: existingDetails.return_1y, unit: '%' });
            if (existingDetails.return_3y) seeded.push({ label: '3-Year Return', value: existingDetails.return_3y, unit: '%' });
        }
        return seeded.length ? seeded : [{ label: '', value: '', unit: (product?.vertical || 'insurance') === 'insurance' ? 'KES' : '%' }];
    });

    // Price bands: for covers like Malkia where the premium itself changes
    // by age band within the same option (cover amount/topline figures stay
    // fixed -- only price moves). Optional -- indicative_premium above
    // stays the fallback shown whenever a product/option has no bands.
    const [priceBands, setPriceBands] = useState(
        existingDetails.price_bands && existingDetails.price_bands.length
            ? existingDetails.price_bands.map(b => ({ label: b.label || '', indicative_premium: b.indicative_premium ?? '' }))
            : []
    );

    // Options (variants) -- e.g. age bands, cover tiers. Each one carries a
    // COMPLETE independent set of details (not a partial override of the
    // product's own details above), including its own topline figures.
    const [variants, setVariants] = useState(
        (product?.variants || []).map(v => ({
            _key: `v-${v.id}`,
            id: v.id,
            label: v.label || '',
            premium_frequency: v.details?.premium_frequency || '',
            indicative_premium: v.details?.indicative_premium ?? '',
            requires_quote: v.details?.requires_quote || false,
            risk_level: v.details?.risk_level || 'low',
            management_fee: v.details?.management_fee ?? '',
            figures: (v.details?.topline_figures && v.details.topline_figures.length)
                ? v.details.topline_figures.map(f => ({ label: f.label || '', value: f.value ?? '', unit: f.unit || '' }))
                : [{ label: '', value: '', unit: '' }],
            priceBands: (v.details?.price_bands && v.details.price_bands.length)
                ? v.details.price_bands.map(b => ({ label: b.label || '', indicative_premium: b.indicative_premium ?? '' }))
                : []
        }))
    );
    const [removedVariantIds, setRemovedVariantIds] = useState([]);

    const [mediaList, setMediaList] = useState(product?.media || []);
    const [documentList, setDocumentList] = useState(product?.documents || []);
    const [newImageUrl, setNewImageUrl] = useState('');
    const [newDoc, setNewDoc] = useState({ label: '', file_url: '', type: 'brochure' });

    // Pre-quote fields (requires_quote products only) -- the customer-facing
    // questions (e.g. Vehicle Usage, Cover Amount) answered before an
    // indicative result is shown. Fields and their own narrowing rules come
    // embedded in products.getOne()'s response, same as variants/media.
    const [prequoteFields, setPrequoteFields] = useState(product?.prequote_fields || []);
    const [outcomeRules, setOutcomeRules] = useState(product?.prequote_outcome_rules || []);
    const [newField, setNewField] = useState({ field_key: '', label: '', field_type: 'dropdown', required: true, section: '', options: [{ label: '', value: '', multiplier: '' }] });
    // Keyed by field id -- the in-progress "narrow this field's options"
    // rule being built for that field. Most fields never get one at all.
    const [ruleDrafts, setRuleDrafts] = useState({});
    // Keyed by field id -- the in-progress "show this field only when..."
    // rule being built for that field. Separate from ruleDrafts above:
    // this decides whether the field renders AT ALL, not which of its own
    // options are allowed.
    const [visibilityDrafts, setVisibilityDrafts] = useState({});
    // The reusable field library -- define a field once, attach it to any
    // product from then on instead of retyping the same options/rules
    // every time. Loaded once; refreshed after saving a new one.
    const [fieldTemplates, setFieldTemplates] = useState([]);
    const [selectedTemplateId, setSelectedTemplateId] = useState('');

    const refreshTemplates = async () => {
        const result = await window.catalogAPI.prequoteFieldTemplates.getAll();
        if (result.status === '4000') setFieldTemplates(result.detail || []);
    };
    useEffect(() => { refreshTemplates(); }, []);
    const [outcomeDraft, setOutcomeDraft] = useState({
        conditions: [{ field_key: '', value: '' }],
        result_title: '',
        result_description: '',
        premium_calc_type: '',
        rate_field_key: '',
        base_rate_percent: '',
        flat_fee: ''
    });

    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (field, value) => {
        setFormData(prev => {
            // Coverage-type options are per-category -- switching category
            // can leave a stale value selected that isn't even in the new
            // list (e.g. 'buildings' after switching from Home to Life).
            if (field === 'category') {
                const validValues = (window.INSURANCE_COVERAGE_TYPES[value] || []).map(o => o.value);
                if (!validValues.includes(prev.coverage_type)) {
                    return { ...prev, category: value, coverage_type: '' };
                }
            }
            return { ...prev, [field]: value };
        });
    };

    const updateFeature = (index, field, value) => {
        setKeyFeatures(prev => prev.map((f, i) => (i === index ? { ...f, [field]: value } : f)));
    };
    const addFeature = () => setKeyFeatures(prev => [...prev, { title: '', description: '' }]);
    const removeFeature = (index) => setKeyFeatures(prev => prev.filter((_, i) => i !== index));

    const updateFigure = (index, field, value) => {
        setToplineFigures(prev => prev.map((f, i) => (i === index ? { ...f, [field]: value } : f)));
    };
    const addFigure = () => setToplineFigures(prev => [...prev, { label: '', value: '', unit: formData.vertical === 'insurance' ? 'KES' : '%' }]);
    const removeFigure = (index) => setToplineFigures(prev => prev.filter((_, i) => i !== index));

    const updatePriceBand = (index, field, value) => {
        setPriceBands(prev => prev.map((b, i) => (i === index ? { ...b, [field]: value } : b)));
    };
    const addPriceBand = () => setPriceBands(prev => [...prev, { label: '', indicative_premium: '' }]);
    const removePriceBand = (index) => setPriceBands(prev => prev.filter((_, i) => i !== index));

    const addVariant = () => {
        setVariants(prev => [...prev, {
            _key: `new-${Date.now()}-${Math.random()}`,
            id: null,
            label: '',
            premium_frequency: '',
            indicative_premium: '',
            requires_quote: false,
            risk_level: 'low',
            management_fee: '',
            figures: [{ label: '', value: '', unit: formData.vertical === 'insurance' ? 'KES' : '%' }],
            priceBands: []
        }]);
    };
    const removeVariant = (key) => {
        const v = variants.find(x => x._key === key);
        if (v && v.id) setRemovedVariantIds(prev => [...prev, v.id]);
        setVariants(prev => prev.filter(x => x._key !== key));
    };
    const updateVariant = (key, field, value) => {
        setVariants(prev => prev.map(v => (v._key === key ? { ...v, [field]: value } : v)));
    };
    const updateVariantFigure = (key, idx, field, value) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, figures: v.figures.map((f, i) => (i === idx ? { ...f, [field]: value } : f)) }
            : v)));
    };
    const addVariantFigure = (key) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, figures: [...v.figures, { label: '', value: '', unit: formData.vertical === 'insurance' ? 'KES' : '%' }] }
            : v)));
    };
    const removeVariantFigure = (key, idx) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, figures: v.figures.filter((_, i) => i !== idx) }
            : v)));
    };

    const updateVariantPriceBand = (key, idx, field, value) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, priceBands: v.priceBands.map((b, i) => (i === idx ? { ...b, [field]: value } : b)) }
            : v)));
    };
    const addVariantPriceBand = (key) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, priceBands: [...v.priceBands, { label: '', indicative_premium: '' }] }
            : v)));
    };
    const removeVariantPriceBand = (key, idx) => {
        setVariants(prev => prev.map(v => (v._key === key
            ? { ...v, priceBands: v.priceBands.filter((_, i) => i !== idx) }
            : v)));
    };

    const buildFigures = (figures) => figures
        .filter(f => f.label.trim())
        .map(f => ({ label: f.label.trim(), value: f.value === '' ? null : parseFloat(f.value), unit: f.unit.trim() || null }));

    const buildPriceBands = (bands) => bands
        .filter(b => b.label.trim())
        .map(b => ({ label: b.label.trim(), indicative_premium: b.indicative_premium === '' ? null : parseFloat(b.indicative_premium) }));

    const buildDetails = () => {
        const features = keyFeatures
            .filter(f => f.title.trim() || f.description.trim())
            .map(f => ({ title: f.title.trim(), description: f.description.trim() }));
        const figures = buildFigures(toplineFigures);
        if (formData.vertical === 'insurance') {
            return {
                category: formData.category,
                coverage_type: formData.coverage_type || null,
                indicative_premium: formData.requires_quote ? null : (formData.indicative_premium === '' ? null : parseFloat(formData.indicative_premium)),
                premium_frequency: formData.premium_frequency || null,
                topline_figures: formData.requires_quote ? [] : figures,
                requires_quote: formData.requires_quote,
                price_bands: formData.requires_quote ? [] : buildPriceBands(priceBands),
                option_label: formData.option_label.trim() || null,
                key_features: features
            };
        }
        return {
            fund_type: formData.fund_type,
            risk_level: formData.risk_level,
            topline_figures: figures,
            option_label: formData.option_label.trim() || null,
            key_features: features,
            management_fee: formData.management_fee === '' ? null : parseFloat(formData.management_fee),
            inception_date: formData.inception_date || null,
            custodian: formData.custodian || null,
            performance_as_of: formData.performance_as_of || null
        };
    };

    const buildVariantDetails = (v) => {
        const figures = buildFigures(v.figures);
        if (formData.vertical === 'insurance') {
            return {
                premium_frequency: v.premium_frequency || null,
                indicative_premium: v.requires_quote ? null : (v.indicative_premium === '' ? null : parseFloat(v.indicative_premium)),
                topline_figures: v.requires_quote ? [] : figures,
                requires_quote: v.requires_quote,
                price_bands: v.requires_quote ? [] : buildPriceBands(v.priceBands)
            };
        }
        return {
            risk_level: v.risk_level,
            management_fee: v.management_fee === '' ? null : parseFloat(v.management_fee),
            topline_figures: figures
        };
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSaving(true);

        const details = buildDetails();
        const payment_details = formData.payment_identifier
            ? { method: formData.payment_method, identifier: formData.payment_identifier }
            : null;

        let result;
        if (isEdit) {
            result = await window.catalogAPI.products.update(product.id, {
                partner_id: parseInt(formData.partner_id),
                underwriter_partner_id: formData.underwriter_partner_id ? parseInt(formData.underwriter_partner_id) : null,
                title: formData.title,
                description: formData.description,
                active: formData.active,
                payment_details,
                details
            });
        } else {
            result = await window.catalogAPI.products.create({
                partner_id: parseInt(formData.partner_id),
                underwriter_partner_id: formData.underwriter_partner_id ? parseInt(formData.underwriter_partner_id) : null,
                vertical: formData.vertical,
                title: formData.title,
                description: formData.description,
                active: formData.active,
                payment_details,
                details
            });
        }

        if (result.status !== '4000') {
            setError(result.message || 'Operation failed. Please try again.');
            setSaving(false);
            return;
        }

        if (isEdit) {
            for (const variantId of removedVariantIds) {
                await window.catalogAPI.variants.delete(variantId);
            }
            for (const v of variants) {
                if (!v.label.trim()) continue;
                const variantDetails = buildVariantDetails(v);
                if (v.id) {
                    await window.catalogAPI.variants.update(v.id, { label: v.label.trim(), details: variantDetails });
                } else {
                    await window.catalogAPI.variants.create(product.id, { label: v.label.trim(), details: variantDetails });
                }
            }
        }

        alert(isEdit ? 'Product updated successfully!' : 'Product created successfully! Reopen it from the list to add images, documents, or options.');
        onSave();
        setSaving(false);
    };

    const refreshMedia = async () => {
        const result = await window.catalogAPI.media.getAll(product.id);
        if (result.status === '4000') setMediaList(result.detail || []);
    };
    const refreshDocuments = async () => {
        const result = await window.catalogAPI.documents.getAll(product.id);
        if (result.status === '4000') setDocumentList(result.detail || []);
    };

    const handleAddImage = async () => {
        if (!newImageUrl.trim()) return;
        const result = await window.catalogAPI.media.create(product.id, newImageUrl.trim(), mediaList.length);
        if (result.status === '4000') {
            setNewImageUrl('');
            refreshMedia();
        } else {
            alert(result.message || 'Failed to add image');
        }
    };

    const handleDeleteImage = async (mediaId) => {
        const result = await window.catalogAPI.media.delete(mediaId);
        if (result.status === '4000') refreshMedia();
    };

    const handleAddDocument = async () => {
        if (!newDoc.label.trim() || !newDoc.file_url.trim()) return;
        const result = await window.catalogAPI.documents.create(product.id, newDoc.label.trim(), newDoc.file_url.trim(), newDoc.type);
        if (result.status === '4000') {
            setNewDoc({ label: '', file_url: '', type: 'brochure' });
            refreshDocuments();
        } else {
            alert(result.message || 'Failed to add document');
        }
    };

    const handleDeleteDocument = async (docId) => {
        const result = await window.catalogAPI.documents.delete(docId);
        if (result.status === '4000') refreshDocuments();
    };

    const refreshPreQuote = async () => {
        const result = await window.catalogAPI.products.getOne(product.id);
        if (result.status === '4000') {
            setPrequoteFields(result.detail.prequote_fields || []);
            setOutcomeRules(result.detail.prequote_outcome_rules || []);
        }
    };

    const updateNewFieldOption = (idx, key, value) => {
        setNewField(prev => ({ ...prev, options: prev.options.map((o, i) => (i === idx ? { ...o, [key]: value } : o)) }));
    };
    const addNewFieldOption = () => setNewField(prev => ({ ...prev, options: [...prev.options, { label: '', value: '', multiplier: '' }] }));
    const removeNewFieldOption = (idx) => setNewField(prev => ({ ...prev, options: prev.options.filter((_, i) => i !== idx) }));

    const handleAddField = async () => {
        const field_key = newField.field_key.trim();
        const label = newField.label.trim();
        // Only a dropdown has a discrete option list/multipliers -- number
        // (customer types a value), toggle (plain yes/no), and date
        // (customer picks a date) all feed the premium formula or a rule
        // condition directly, with nothing to pick from.
        const needsOptions = newField.field_type === 'dropdown';
        const options = !needsOptions ? [] : newField.options
            .filter(o => o.label.trim() && o.value.trim())
            .map(o => ({
                label: o.label.trim(),
                value: o.value.trim(),
                // Omit entirely rather than send an empty string -- a
                // missing multiplier means "doesn't affect the premium",
                // distinct from an explicit x1 someone might want to
                // change later.
                ...(o.multiplier.toString().trim() ? { multiplier: parseFloat(o.multiplier) } : {})
            }));
        if (!field_key || !label || (needsOptions && options.length === 0)) {
            alert(needsOptions ? 'Provide a field key, a label, and at least one option.' : 'Provide a field key and a label.');
            return;
        }
        const result = await window.catalogAPI.prequoteFields.create(product.id, {
            field_key, label, options, field_type: newField.field_type, sort_order: prequoteFields.length,
            required: newField.required, section: newField.section.trim() || null
        });
        if (result.status === '4000') {
            setNewField({ field_key: '', label: '', field_type: 'dropdown', required: true, section: '', options: [{ label: '', value: '', multiplier: '' }] });
            refreshPreQuote();
        } else {
            alert(result.message || 'Failed to add field');
        }
    };
    const handleDeleteField = async (fieldId) => {
        const result = await window.catalogAPI.prequoteFields.delete(fieldId);
        if (result.status === '4000') refreshPreQuote();
    };

    // Attaching a template just creates a normal field with the template's
    // data copied in -- there's no link kept to the template afterward,
    // same relationship a form template usually has to the forms made from it.
    const handleAttachTemplate = async () => {
        const tpl = fieldTemplates.find(t => String(t.id) === String(selectedTemplateId));
        if (!tpl) return;
        const result = await window.catalogAPI.prequoteFields.create(product.id, {
            field_key: tpl.field_key,
            label: tpl.label,
            field_type: tpl.field_type,
            options: tpl.options || [],
            required: tpl.required,
            section: tpl.section,
            sort_order: prequoteFields.length
        });
        if (result.status === '4000') {
            setSelectedTemplateId('');
            refreshPreQuote();
        } else {
            alert(result.message || 'Failed to attach field from library');
        }
    };

    // The inverse -- save an already-created field as a template so it can
    // be reused on other products. The field itself is untouched; this
    // only copies its current data into the library.
    const handleSaveFieldAsTemplate = async (field) => {
        const result = await window.catalogAPI.prequoteFieldTemplates.create({
            field_key: field.field_key,
            label: field.label,
            field_type: field.field_type,
            options: field.options || [],
            required: field.required,
            section: field.section
        });
        if (result.status === '4000') {
            refreshTemplates();
        } else {
            alert(result.message || 'Failed to save field to library');
        }
    };

    const handleDeleteTemplate = async (templateId) => {
        if (!confirm('Remove this field from the library? Products that already attached it keep their own copy.')) return;
        const result = await window.catalogAPI.prequoteFieldTemplates.delete(templateId);
        if (result.status === '4000') refreshTemplates();
    };

    const getRuleDraft = (fieldId) => ruleDrafts[fieldId] || { conditions: [{ field_key: '', value: '' }], allowed: [] };
    const setRuleDraft = (fieldId, draft) => setRuleDrafts(prev => ({ ...prev, [fieldId]: draft }));
    const addConditionRow = (fieldId) => {
        const d = getRuleDraft(fieldId);
        setRuleDraft(fieldId, { ...d, conditions: [...d.conditions, { field_key: '', value: '' }] });
    };
    const removeConditionRow = (fieldId, idx) => {
        const d = getRuleDraft(fieldId);
        setRuleDraft(fieldId, { ...d, conditions: d.conditions.filter((_, i) => i !== idx) });
    };
    const updateConditionRow = (fieldId, idx, key, value) => {
        const d = getRuleDraft(fieldId);
        setRuleDraft(fieldId, { ...d, conditions: d.conditions.map((c, i) => (i === idx ? { ...c, [key]: value } : c)) });
    };
    const toggleAllowedOption = (fieldId, value) => {
        const d = getRuleDraft(fieldId);
        const allowed = d.allowed.includes(value) ? d.allowed.filter(v => v !== value) : [...d.allowed, value];
        setRuleDraft(fieldId, { ...d, allowed });
    };
    const handleAddRule = async (field) => {
        const d = getRuleDraft(field.id);
        const conditions = d.conditions.filter(c => c.field_key && c.value);
        if (conditions.length === 0 || d.allowed.length === 0) {
            alert("Add at least one condition and select which options are allowed when it's met.");
            return;
        }
        const result = await window.catalogAPI.prequoteFieldRules.create(field.id, {
            conditions, allowed_options: d.allowed, rule_order: (field.rules || []).length
        });
        if (result.status === '4000') {
            setRuleDraft(field.id, { conditions: [{ field_key: '', value: '' }], allowed: [] });
            refreshPreQuote();
        } else {
            alert(result.message || 'Failed to add rule');
        }
    };
    const handleDeleteRule = async (ruleId) => {
        const result = await window.catalogAPI.prequoteFieldRules.delete(ruleId);
        if (result.status === '4000') refreshPreQuote();
    };

    const getVisibilityDraft = (fieldId) => visibilityDrafts[fieldId] || { conditions: [{ field_key: '', value: '' }] };
    const setVisibilityDraft = (fieldId, draft) => setVisibilityDrafts(prev => ({ ...prev, [fieldId]: draft }));
    const addVisibilityConditionRow = (fieldId) => {
        const d = getVisibilityDraft(fieldId);
        setVisibilityDraft(fieldId, { ...d, conditions: [...d.conditions, { field_key: '', value: '' }] });
    };
    const removeVisibilityConditionRow = (fieldId, idx) => {
        const d = getVisibilityDraft(fieldId);
        setVisibilityDraft(fieldId, { ...d, conditions: d.conditions.filter((_, i) => i !== idx) });
    };
    const updateVisibilityConditionRow = (fieldId, idx, key, value) => {
        const d = getVisibilityDraft(fieldId);
        setVisibilityDraft(fieldId, { ...d, conditions: d.conditions.map((c, i) => (i === idx ? { ...c, [key]: value } : c)) });
    };
    const handleAddVisibilityRule = async (field) => {
        const d = getVisibilityDraft(field.id);
        const conditions = d.conditions.filter(c => c.field_key && c.value);
        if (conditions.length === 0) {
            alert('Add at least one condition for when this field should show.');
            return;
        }
        const result = await window.catalogAPI.prequoteVisibilityRules.create(field.id, {
            conditions, rule_order: (field.visibility_rules || []).length
        });
        if (result.status === '4000') {
            setVisibilityDraft(field.id, { conditions: [{ field_key: '', value: '' }] });
            refreshPreQuote();
        } else {
            alert(result.message || 'Failed to add visibility rule');
        }
    };
    const handleDeleteVisibilityRule = async (ruleId) => {
        const result = await window.catalogAPI.prequoteVisibilityRules.delete(ruleId);
        if (result.status === '4000') refreshPreQuote();
    };

    const addOutcomeCondition = () => setOutcomeDraft(prev => ({ ...prev, conditions: [...prev.conditions, { field_key: '', value: '' }] }));
    const removeOutcomeCondition = (idx) => setOutcomeDraft(prev => ({ ...prev, conditions: prev.conditions.filter((_, i) => i !== idx) }));
    const updateOutcomeCondition = (idx, key, value) => {
        setOutcomeDraft(prev => ({ ...prev, conditions: prev.conditions.map((c, i) => (i === idx ? { ...c, [key]: value } : c)) }));
    };
    const handleAddOutcome = async () => {
        const conditions = outcomeDraft.conditions.filter(c => c.field_key && c.value);
        if (conditions.length === 0 || !outcomeDraft.result_title.trim()) {
            alert('Add at least one condition and a result title.');
            return;
        }
        const calcType = outcomeDraft.premium_calc_type || null;
        if (calcType === 'percentage_of_field' && (!outcomeDraft.rate_field_key || !outcomeDraft.base_rate_percent.toString().trim())) {
            alert('Pick which field is the base value and provide a base rate percentage.');
            return;
        }
        if (calcType === 'flat_fee' && !outcomeDraft.flat_fee.toString().trim()) {
            alert('Provide a flat fee.');
            return;
        }
        const result = await window.catalogAPI.prequoteOutcomeRules.create(product.id, {
            conditions,
            result_title: outcomeDraft.result_title.trim(),
            result_description: outcomeDraft.result_description.trim() || null,
            rule_order: outcomeRules.length,
            premium_calc_type: calcType,
            rate_field_key: calcType === 'percentage_of_field' ? outcomeDraft.rate_field_key : null,
            base_rate_percent: calcType === 'percentage_of_field' ? parseFloat(outcomeDraft.base_rate_percent) : null,
            flat_fee: calcType === 'flat_fee' ? parseFloat(outcomeDraft.flat_fee) : null
        });
        if (result.status === '4000') {
            setOutcomeDraft({
                conditions: [{ field_key: '', value: '' }], result_title: '', result_description: '',
                premium_calc_type: '', rate_field_key: '', base_rate_percent: '', flat_fee: ''
            });
            refreshPreQuote();
        } else {
            alert(result.message || 'Failed to add result rule');
        }
    };
    const handleDeleteOutcome = async (ruleId) => {
        const result = await window.catalogAPI.prequoteOutcomeRules.delete(ruleId);
        if (result.status === '4000') refreshPreQuote();
    };

    const inputCls = "w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-indigo-500 outline-none";
    const labelCls = "block text-sm font-medium text-gray-700 mb-1";

    const renderFigures = (figures, update, add, remove) => (
        <div className="space-y-2">
            {figures.map((f, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                    <input
                        type="text"
                        value={f.label}
                        onChange={(e) => update(idx, 'label', e.target.value)}
                        className={inputCls}
                        placeholder="Label, e.g. Cancer Cover"
                    />
                    <input
                        type="number"
                        step="0.01"
                        value={f.value}
                        onChange={(e) => update(idx, 'value', e.target.value)}
                        className={`${inputCls} w-32 flex-shrink-0`}
                        placeholder="Value"
                    />
                    <input
                        type="text"
                        value={f.unit}
                        onChange={(e) => update(idx, 'unit', e.target.value)}
                        className={`${inputCls} w-20 flex-shrink-0`}
                        placeholder="Unit"
                    />
                    <button type="button" onClick={() => remove(idx)} className="px-1 text-gray-400 hover:text-red-500 flex-shrink-0">
                        <window.Icons.X />
                    </button>
                </div>
            ))}
            <button type="button" onClick={add} className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                + Add figure
            </button>
        </div>
    );

    const renderPriceBands = (bands, update, add, remove) => (
        <div className="space-y-2">
            {bands.map((b, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                    <input
                        type="text"
                        value={b.label}
                        onChange={(e) => update(idx, 'label', e.target.value)}
                        className={inputCls}
                        placeholder="Age band, e.g. 18-30"
                    />
                    <input
                        type="number"
                        step="0.01"
                        value={b.indicative_premium}
                        onChange={(e) => update(idx, 'indicative_premium', e.target.value)}
                        className={`${inputCls} w-36 flex-shrink-0`}
                        placeholder="Premium (KES)"
                    />
                    <button type="button" onClick={() => remove(idx)} className="px-1 text-gray-400 hover:text-red-500 flex-shrink-0">
                        <window.Icons.X />
                    </button>
                </div>
            ))}
            <button type="button" onClick={add} className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                + Add price band
            </button>
        </div>
    );

    return (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50 fade-in">
            <div className="bg-white rounded-xl shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto">
                <div className="sticky top-0 bg-white border-b px-6 py-4 flex justify-between items-center z-10">
                    <h3 className="text-xl font-bold text-gray-800">
                        {isEdit ? 'Edit Product' : 'Add New Product'}
                    </h3>
                    <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
                        <window.Icons.X />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="p-6 space-y-6">
                    {/* Shared fields */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                            <label className={labelCls}>Vertical *</label>
                            <select
                                value={formData.vertical}
                                onChange={(e) => handleChange('vertical', e.target.value)}
                                className={inputCls}
                                disabled={isEdit}
                                required
                            >
                                {window.PRODUCT_VERTICALS.map(v => (
                                    <option key={v.value} value={v.value}>{v.label}</option>
                                ))}
                            </select>
                            {isEdit && <p className="text-xs text-gray-500 mt-1">Vertical can't change after a product is created.</p>}
                        </div>

                        <div>
                            <label className={labelCls}>Partner *</label>
                            <select
                                value={formData.partner_id}
                                onChange={(e) => handleChange('partner_id', e.target.value)}
                                className={inputCls}
                                required
                            >
                                {partners.map(p => (
                                    <option key={p.id} value={p.id}>{p.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="md:col-span-2">
                            <label className={labelCls}>Underwriter / Fund Manager (for automations)</label>
                            <select
                                value={formData.underwriter_partner_id}
                                onChange={(e) => handleChange('underwriter_partner_id', e.target.value)}
                                className={inputCls}
                            >
                                <option value="">Same as Partner above</option>
                                {partners.map(p => (
                                    <option key={p.id} value={p.id}>
                                        {p.name}{p.payment_method ? ` — ${p.payment_method} ${p.payment_identifier || ''}` : ' (no payment method set)'}
                                    </option>
                                ))}
                            </select>
                            <p className="text-xs text-gray-500 mt-1">
                                Who a user's automatic payment on this product actually goes to. Only set this when it's different from the Partner above (e.g. Partner is the selling agent, but the underwriter holding the money is someone else). Set the underwriter's Till/Paybill on their own Partner record first.
                            </p>
                        </div>

                        <div className="md:col-span-2">
                            <label className={labelCls}>Title *</label>
                            <input
                                type="text"
                                value={formData.title}
                                onChange={(e) => handleChange('title', e.target.value)}
                                className={inputCls}
                                placeholder={formData.vertical === 'insurance' ? 'e.g., Kilele Family Health Shield' : 'e.g., Mizani Balanced Growth Fund'}
                                required
                            />
                        </div>

                        <div className="md:col-span-2">
                            <label className={labelCls}>Description</label>
                            <textarea
                                value={formData.description}
                                onChange={(e) => handleChange('description', e.target.value)}
                                rows={3}
                                className={inputCls}
                            />
                        </div>

                        {/* Payment Details */}
                        <div className="md:col-span-2 border-l-4 border-amber-400 bg-amber-50 rounded-lg p-4">
                            <h4 className="font-semibold text-gray-800 mb-3">Payment Details</h4>
                            <div className="space-y-3">
                                <div>
                                    <label className="flex items-center gap-3 cursor-pointer mb-2">
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            value="paybill"
                                            checked={formData.payment_method === 'paybill'}
                                            onChange={(e) => handleChange('payment_method', e.target.value)}
                                            className="w-4 h-4 text-amber-600"
                                        />
                                        <span className="text-sm font-medium text-gray-700">Paybill</span>
                                    </label>
                                    <label className="flex items-center gap-3 cursor-pointer">
                                        <input
                                            type="radio"
                                            name="payment_method"
                                            value="till"
                                            checked={formData.payment_method === 'till'}
                                            onChange={(e) => handleChange('payment_method', e.target.value)}
                                            className="w-4 h-4 text-amber-600"
                                        />
                                        <span className="text-sm font-medium text-gray-700">Till Number</span>
                                    </label>
                                </div>
                                <div>
                                    <label className={labelCls}>
                                        {formData.payment_method === 'paybill' ? 'Paybill Number' : 'Till Number'}
                                    </label>
                                    <input
                                        type="text"
                                        value={formData.payment_identifier}
                                        onChange={(e) => handleChange('payment_identifier', e.target.value)}
                                        className={inputCls}
                                        placeholder={formData.payment_method === 'paybill' ? 'e.g., 123456' : 'e.g., 654321'}
                                    />
                                </div>
                            </div>
                        </div>

                        {isEdit && (
                            <div className="flex items-center gap-6">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={formData.active}
                                        onChange={(e) => handleChange('active', e.target.checked)}
                                        className="w-4 h-4 text-indigo-600 rounded focus:ring-2 focus:ring-indigo-500"
                                    />
                                    <span className="text-sm font-medium text-gray-700">Active</span>
                                </label>
                            </div>
                        )}
                    </div>

                    {/* Vertical-specific details */}
                    {formData.vertical === 'insurance' ? (
                        <div className="border-t pt-5">
                            <h4 className="font-semibold text-gray-800 mb-3">Insurance details</h4>
                            <div className="mb-4">
                                <label className={labelCls}>
                                    This Option's Name <span className="text-xs text-gray-400">(optional — shown on the options switcher next to your other options, e.g. "KES 50,000 Cover". Leave blank to just show "Option 1")</span>
                                </label>
                                <input type="text" value={formData.option_label}
                                    onChange={(e) => handleChange('option_label', e.target.value)} className={inputCls}
                                    placeholder='e.g., KES 50,000 Cover' />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                <div>
                                    <label className={labelCls}>Category *</label>
                                    <select
                                        value={formData.category}
                                        onChange={(e) => handleChange('category', e.target.value)}
                                        className={inputCls}
                                        required
                                    >
                                        {window.INSURANCE_CATEGORIES.map(c => (
                                            <option key={c.value} value={c.value}>{c.label}</option>
                                        ))}
                                    </select>
                                </div>
                                {(window.INSURANCE_COVERAGE_TYPES[formData.category] || []).length > 0 && (
                                    <div>
                                        <label className={labelCls}>
                                            Coverage Type <span className="text-xs text-gray-400">(optional — powers the catalog's sub-filter)</span>
                                        </label>
                                        <select
                                            value={formData.coverage_type}
                                            onChange={(e) => handleChange('coverage_type', e.target.value)}
                                            className={inputCls}
                                        >
                                            <option value="">-- None --</option>
                                            {window.INSURANCE_COVERAGE_TYPES[formData.category].map(t => (
                                                <option key={t.value} value={t.value}>{t.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                                <div>
                                    <label className={labelCls}>Premium Frequency</label>
                                    <select
                                        value={formData.premium_frequency}
                                        onChange={(e) => handleChange('premium_frequency', e.target.value)}
                                        className={inputCls}
                                    >
                                        {window.PREMIUM_FREQUENCIES.map(f => (
                                            <option key={f.value} value={f.value}>{f.label}</option>
                                        ))}
                                    </select>
                                </div>
                                {!formData.requires_quote && (
                                    <div>
                                        <label className={labelCls}>Indicative Premium (KES)</label>
                                        <input type="number" step="0.01" value={formData.indicative_premium}
                                            onChange={(e) => handleChange('indicative_premium', e.target.value)} className={inputCls} />
                                    </div>
                                )}
                            </div>
                            <div className="mb-4">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={formData.requires_quote}
                                        onChange={(e) => handleChange('requires_quote', e.target.checked)}
                                        className="w-4 h-4 text-indigo-600 rounded focus:ring-2 focus:ring-indigo-500"
                                    />
                                    <span className="text-sm font-medium text-gray-700">Requires a personalized quote (no fixed pricing)</span>
                                </label>
                                <p className="text-xs text-gray-500 mt-1 ml-6">
                                    For products like Drive Flexi where the customer must get a quote from an agent instead of seeing a fixed premium/cover. Hides the premium and topline figures below and shows a "Get a Personalized Quote" call to action on the storefront instead.
                                </p>
                            </div>
                            {formData.requires_quote && (
                                <div className="mb-4">
                                    {isEdit ? (
                                        <div className="border border-gray-200 rounded-lg p-4 space-y-5">
                                            <div>
                                                <h4 className="font-semibold text-gray-800 mb-1">Pre-Quote Fields</h4>
                                                <p className="text-xs text-gray-500 mb-3">
                                                    Questions shown to the customer before this product's indicative result (e.g. Comprehensive vs Third Party). Answered in the order below -- a field can only be narrowed by one that comes before it.
                                                </p>
                                                <div className="space-y-3 mb-3">
                                                    {prequoteFields.map((f, fieldIdx) => (
                                                        <div key={f.id} className="bg-gray-50 rounded-lg p-3">
                                                            <div className="flex items-center justify-between">
                                                                <div>
                                                                    <span className="text-sm font-medium text-gray-800">{f.label}</span>
                                                                    <span className="text-xs text-gray-400 ml-2">key: {f.field_key}</span>
                                                                    {f.field_type !== 'dropdown' && (
                                                                        <span className="text-xs bg-blue-50 text-blue-600 border border-blue-200 rounded px-1.5 py-0.5 ml-2">{f.field_type}</span>
                                                                    )}
                                                                    {f.required === false && (
                                                                        <span className="text-xs bg-gray-100 text-gray-500 border border-gray-200 rounded px-1.5 py-0.5 ml-2">optional</span>
                                                                    )}
                                                                    {f.section && (
                                                                        <span className="text-xs bg-purple-50 text-purple-600 border border-purple-200 rounded px-1.5 py-0.5 ml-2">{f.section}</span>
                                                                    )}
                                                                </div>
                                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleSaveFieldAsTemplate(f)}
                                                                        className="text-xs text-indigo-600 hover:text-indigo-800 font-medium whitespace-nowrap"
                                                                        title="Save this field to the reusable library"
                                                                    >
                                                                        + Save to library
                                                                    </button>
                                                                    <button type="button" onClick={() => handleDeleteField(f.id)} className="text-gray-400 hover:text-red-500">
                                                                        <window.Icons.Trash />
                                                                    </button>
                                                                </div>
                                                            </div>
                                                            {f.field_type === 'number' ? (
                                                                <p className="text-xs text-gray-500 mt-2">Free-entry number -- the customer types their own value.</p>
                                                            ) : f.field_type === 'toggle' ? (
                                                                <p className="text-xs text-gray-500 mt-2">Yes/No switch.</p>
                                                            ) : f.field_type === 'date' ? (
                                                                <p className="text-xs text-gray-500 mt-2">Customer picks a date.</p>
                                                            ) : f.field_type === 'text' ? (
                                                                <p className="text-xs text-gray-500 mt-2">Free-text disclosure -- sent along with the quote, never used in a rule.</p>
                                                            ) : (
                                                                <div className="flex flex-wrap gap-1 mt-2">
                                                                    {(f.options || []).map((o, i) => (
                                                                        <span key={i} className="text-xs bg-white border border-gray-200 rounded px-2 py-0.5 text-gray-600">
                                                                            {o.label}{o.multiplier != null ? ` (x${o.multiplier})` : ''}
                                                                        </span>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {(f.rules || []).length > 0 && (
                                                                <div className="mt-3 space-y-1">
                                                                    {f.rules.map(r => (
                                                                        <div key={r.id} className="flex items-center justify-between text-xs bg-white border border-gray-200 rounded px-2 py-1">
                                                                            <span>
                                                                                IF {r.conditions.map(c => `${c.field_key}=${c.value}`).join(' AND ')} &rarr; {r.allowed_options.join(', ')}
                                                                            </span>
                                                                            <button type="button" onClick={() => handleDeleteRule(r.id)} className="text-gray-400 hover:text-red-500 ml-2">
                                                                                <window.Icons.X />
                                                                            </button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {fieldIdx > 0 && f.field_type === 'dropdown' && (
                                                                <div className="mt-3 border-t border-gray-200 pt-2">
                                                                    <p className="text-xs text-gray-500 mb-1">Narrow this field's options based on an earlier answer (optional)</p>
                                                                    {getRuleDraft(f.id).conditions.map((c, cIdx) => (
                                                                        <div key={cIdx} className="flex gap-2 items-center mb-1">
                                                                            <select
                                                                                value={c.field_key}
                                                                                onChange={(e) => updateConditionRow(f.id, cIdx, 'field_key', e.target.value)}
                                                                                className={`${inputCls} text-xs py-1`}
                                                                            >
                                                                                <option value="">If field...</option>
                                                                                {prequoteFields.slice(0, fieldIdx).map(pf => (
                                                                                    <option key={pf.field_key} value={pf.field_key}>{pf.label}</option>
                                                                                ))}
                                                                            </select>
                                                                            <span className="text-xs text-gray-400">=</span>
                                                                            <select
                                                                                value={c.value}
                                                                                onChange={(e) => updateConditionRow(f.id, cIdx, 'value', e.target.value)}
                                                                                className={`${inputCls} text-xs py-1`}
                                                                            >
                                                                                <option value="">value...</option>
                                                                                {(prequoteFields.find(pf => pf.field_key === c.field_key)?.options || []).map(o => (
                                                                                    <option key={o.value} value={o.value}>{o.label}</option>
                                                                                ))}
                                                                            </select>
                                                                            {getRuleDraft(f.id).conditions.length > 1 && (
                                                                                <button type="button" onClick={() => removeConditionRow(f.id, cIdx)} className="text-gray-400 hover:text-red-500">
                                                                                    <window.Icons.X />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                    <button type="button" onClick={() => addConditionRow(f.id)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                                                                        + Add condition
                                                                    </button>
                                                                    <p className="text-xs text-gray-500 mt-2 mb-1">Then only allow these options:</p>
                                                                    <div className="flex flex-wrap gap-2 mb-2">
                                                                        {(f.options || []).map(o => (
                                                                            <label key={o.value} className="flex items-center gap-1 text-xs bg-white border border-gray-200 rounded px-2 py-1 cursor-pointer">
                                                                                <input
                                                                                    type="checkbox"
                                                                                    checked={getRuleDraft(f.id).allowed.includes(o.value)}
                                                                                    onChange={() => toggleAllowedOption(f.id, o.value)}
                                                                                />
                                                                                {o.label}
                                                                            </label>
                                                                        ))}
                                                                    </div>
                                                                    <button type="button" onClick={() => handleAddRule(f)} className="text-xs px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700">
                                                                        Add rule
                                                                    </button>
                                                                </div>
                                                            )}

                                                            {(f.visibility_rules || []).length > 0 && (
                                                                <div className="mt-3 space-y-1">
                                                                    {f.visibility_rules.map(r => (
                                                                        <div key={r.id} className="flex items-center justify-between text-xs bg-white border border-gray-200 rounded px-2 py-1">
                                                                            <span>
                                                                                Shown only IF {r.conditions.map(c => `${c.field_key}=${c.value}`).join(' AND ')}
                                                                            </span>
                                                                            <button type="button" onClick={() => handleDeleteVisibilityRule(r.id)} className="text-gray-400 hover:text-red-500 ml-2">
                                                                                <window.Icons.X />
                                                                            </button>
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}

                                                            {fieldIdx > 0 && (
                                                                <div className="mt-3 border-t border-gray-200 pt-2">
                                                                    <p className="text-xs text-gray-500 mb-1">Show this field only when... (optional -- leave unset to always show it)</p>
                                                                    {getVisibilityDraft(f.id).conditions.map((c, cIdx) => (
                                                                        <div key={cIdx} className="flex gap-2 items-center mb-1">
                                                                            <select
                                                                                value={c.field_key}
                                                                                onChange={(e) => updateVisibilityConditionRow(f.id, cIdx, 'field_key', e.target.value)}
                                                                                className={`${inputCls} text-xs py-1`}
                                                                            >
                                                                                <option value="">If field...</option>
                                                                                {prequoteFields.slice(0, fieldIdx).map(pf => (
                                                                                    <option key={pf.field_key} value={pf.field_key}>{pf.label}</option>
                                                                                ))}
                                                                            </select>
                                                                            <span className="text-xs text-gray-400">=</span>
                                                                            {(() => {
                                                                                const condField = prequoteFields.find(pf => pf.field_key === c.field_key);
                                                                                return condField && condField.field_type === 'toggle' ? (
                                                                                    <select
                                                                                        value={c.value}
                                                                                        onChange={(e) => updateVisibilityConditionRow(f.id, cIdx, 'value', e.target.value)}
                                                                                        className={`${inputCls} text-xs py-1`}
                                                                                    >
                                                                                        <option value="">value...</option>
                                                                                        <option value="yes">Yes</option>
                                                                                        <option value="no">No</option>
                                                                                    </select>
                                                                                ) : condField && condField.field_type === 'dropdown' ? (
                                                                                    <select
                                                                                        value={c.value}
                                                                                        onChange={(e) => updateVisibilityConditionRow(f.id, cIdx, 'value', e.target.value)}
                                                                                        className={`${inputCls} text-xs py-1`}
                                                                                    >
                                                                                        <option value="">value...</option>
                                                                                        {(condField.options || []).map(o => (
                                                                                            <option key={o.value} value={o.value}>{o.label}</option>
                                                                                        ))}
                                                                                    </select>
                                                                                ) : (
                                                                                    <input
                                                                                        type="text"
                                                                                        value={c.value}
                                                                                        onChange={(e) => updateVisibilityConditionRow(f.id, cIdx, 'value', e.target.value)}
                                                                                        className={`${inputCls} text-xs py-1`}
                                                                                        placeholder="value..."
                                                                                    />
                                                                                );
                                                                            })()}
                                                                            {getVisibilityDraft(f.id).conditions.length > 1 && (
                                                                                <button type="button" onClick={() => removeVisibilityConditionRow(f.id, cIdx)} className="text-gray-400 hover:text-red-500">
                                                                                    <window.Icons.X />
                                                                                </button>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                    <button type="button" onClick={() => addVisibilityConditionRow(f.id)} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium">
                                                                        + Add condition
                                                                    </button>
                                                                    <button type="button" onClick={() => handleAddVisibilityRule(f)} className="text-xs px-3 py-1 bg-indigo-600 text-white rounded hover:bg-indigo-700 block mt-2">
                                                                        Add visibility rule
                                                                    </button>
                                                                </div>
                                                            )}
                                                        </div>
                                                    ))}
                                                </div>

                                                {fieldTemplates.length > 0 && (
                                                    <div className="bg-indigo-50 border border-indigo-200 rounded-lg p-3 mb-3 flex items-center gap-2">
                                                        <select
                                                            value={selectedTemplateId}
                                                            onChange={(e) => setSelectedTemplateId(e.target.value)}
                                                            className={`${inputCls} text-sm flex-1`}
                                                        >
                                                            <option value="">Pick from the field library...</option>
                                                            {fieldTemplates.map(t => (
                                                                <option key={t.id} value={t.id}>{t.label} ({t.field_type})</option>
                                                            ))}
                                                        </select>
                                                        <button
                                                            type="button"
                                                            onClick={handleAttachTemplate}
                                                            disabled={!selectedTemplateId}
                                                            className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition text-sm disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
                                                        >
                                                            Attach
                                                        </button>
                                                        {selectedTemplateId && (
                                                            <button
                                                                type="button"
                                                                onClick={() => handleDeleteTemplate(selectedTemplateId)}
                                                                className="text-gray-400 hover:text-red-500 flex-shrink-0"
                                                                title="Remove from library"
                                                            >
                                                                <window.Icons.Trash />
                                                            </button>
                                                        )}
                                                    </div>
                                                )}

                                                <div className="bg-white border border-dashed border-gray-300 rounded-lg p-3">
                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-2">
                                                        <input
                                                            type="text"
                                                            value={newField.field_key}
                                                            onChange={(e) => setNewField(prev => ({ ...prev, field_key: e.target.value }))}
                                                            className={`${inputCls} text-sm`}
                                                            placeholder="Field key, e.g. cover_amount"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={newField.label}
                                                            onChange={(e) => setNewField(prev => ({ ...prev, label: e.target.value }))}
                                                            className={`${inputCls} text-sm`}
                                                            placeholder="Label shown to customer, e.g. Cover Amount"
                                                        />
                                                    </div>
                                                    <div className="flex gap-4 mb-3">
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="radio"
                                                                checked={newField.field_type === 'dropdown'}
                                                                onChange={() => setNewField(prev => ({ ...prev, field_type: 'dropdown' }))}
                                                            />
                                                            Dropdown (fixed options)
                                                        </label>
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="radio"
                                                                checked={newField.field_type === 'number'}
                                                                onChange={() => setNewField(prev => ({ ...prev, field_type: 'number' }))}
                                                            />
                                                            Number (customer types a value, e.g. car value)
                                                        </label>
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="radio"
                                                                checked={newField.field_type === 'toggle'}
                                                                onChange={() => setNewField(prev => ({ ...prev, field_type: 'toggle' }))}
                                                            />
                                                            Toggle (Yes/No)
                                                        </label>
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="radio"
                                                                checked={newField.field_type === 'date'}
                                                                onChange={() => setNewField(prev => ({ ...prev, field_type: 'date' }))}
                                                            />
                                                            Date
                                                        </label>
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="radio"
                                                                checked={newField.field_type === 'text'}
                                                                onChange={() => setNewField(prev => ({ ...prev, field_type: 'text' }))}
                                                            />
                                                            Free text (disclosure -- e.g. pre-existing conditions; never used in a rule)
                                                        </label>
                                                    </div>
                                                    <div className="flex items-center gap-4 mb-3">
                                                        <label className="flex items-center gap-1 text-xs text-gray-700 cursor-pointer">
                                                            <input
                                                                type="checkbox"
                                                                checked={newField.required}
                                                                onChange={(e) => setNewField(prev => ({ ...prev, required: e.target.checked }))}
                                                            />
                                                            Required -- customer must answer before a result can be shown
                                                        </label>
                                                        <input
                                                            type="text"
                                                            value={newField.section}
                                                            onChange={(e) => setNewField(prev => ({ ...prev, section: e.target.value }))}
                                                            className={`${inputCls} text-xs py-1 w-56 flex-shrink-0`}
                                                            placeholder="Section (optional), e.g. Personal Details"
                                                        />
                                                    </div>
                                                    {newField.field_type === 'dropdown' ? (
                                                        <>
                                                            <p className="text-xs text-gray-500 mb-1">
                                                                Options for this field -- the optional multiplier scales the indicative premium when this option is picked (e.g. Commercial = 1.4). Leave blank if this field doesn't affect pricing.
                                                            </p>
                                                            {newField.options.map((o, idx) => (
                                                                <div key={idx} className="flex gap-2 items-center mb-1">
                                                                    <input
                                                                        type="text"
                                                                        value={o.label}
                                                                        onChange={(e) => updateNewFieldOption(idx, 'label', e.target.value)}
                                                                        className={`${inputCls} text-sm`}
                                                                        placeholder="Shown to customer, e.g. Commercial"
                                                                    />
                                                                    <input
                                                                        type="text"
                                                                        value={o.value}
                                                                        onChange={(e) => updateNewFieldOption(idx, 'value', e.target.value)}
                                                                        className={`${inputCls} text-sm`}
                                                                        placeholder="Stored value, e.g. commercial"
                                                                    />
                                                                    <input
                                                                        type="number"
                                                                        step="0.01"
                                                                        value={o.multiplier}
                                                                        onChange={(e) => updateNewFieldOption(idx, 'multiplier', e.target.value)}
                                                                        className={`${inputCls} text-sm w-24 flex-shrink-0`}
                                                                        placeholder="x1.4"
                                                                    />
                                                                    {newField.options.length > 1 && (
                                                                        <button type="button" onClick={() => removeNewFieldOption(idx)} className="text-gray-400 hover:text-red-500 flex-shrink-0">
                                                                            <window.Icons.X />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            ))}
                                                            <button type="button" onClick={addNewFieldOption} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium block mb-2">
                                                                + Add option
                                                            </button>
                                                        </>
                                                    ) : newField.field_type === 'number' ? (
                                                        <p className="text-xs text-gray-500 mb-3">
                                                            No options needed -- the customer types a number directly (e.g. 325000). Reference this field's key as the base value in a Result Rule below.
                                                        </p>
                                                    ) : newField.field_type === 'toggle' ? (
                                                        <p className="text-xs text-gray-500 mb-3">
                                                            A Yes/No switch -- no options needed.
                                                        </p>
                                                    ) : newField.field_type === 'date' ? (
                                                        <p className="text-xs text-gray-500 mb-3">
                                                            Customer picks a date -- no options needed.
                                                        </p>
                                                    ) : (
                                                        <p className="text-xs text-gray-500 mb-3">
                                                            Customer types free text (e.g. pre-existing conditions) -- no options needed, and never usable as a rule condition since it has no fixed values to match. Sent along with the quote for the agent to read.
                                                        </p>
                                                    )}
                                                    <button type="button" onClick={handleAddField} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition text-sm">
                                                        Add field
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="border-t border-gray-200 pt-4">
                                                <h4 className="font-semibold text-gray-800 mb-1">Result Rules</h4>
                                                <p className="text-xs text-gray-500 mb-3">
                                                    Once every field above is answered, these decide what the customer sees (e.g. "Comprehensive"). If nothing matches, the app tells the customer honestly instead of guessing.
                                                </p>
                                                <div className="space-y-1 mb-3">
                                                    {outcomeRules.map(r => (
                                                        <div key={r.id} className="flex items-center justify-between text-xs bg-gray-50 border border-gray-200 rounded px-2 py-1">
                                                            <span>
                                                                IF {r.conditions.map(c => `${c.field_key}=${c.value}`).join(' AND ')} &rarr; <strong>{r.result_title}</strong>
                                                                {r.premium_calc_type === 'percentage_of_field' && (
                                                                    <span className="text-gray-500"> ({r.rate_field_key} &times; {r.base_rate_percent}% &times; multipliers)</span>
                                                                )}
                                                                {r.premium_calc_type === 'flat_fee' && (
                                                                    <span className="text-gray-500"> (flat KES {r.flat_fee})</span>
                                                                )}
                                                            </span>
                                                            <button type="button" onClick={() => handleDeleteOutcome(r.id)} className="text-gray-400 hover:text-red-500 ml-2">
                                                                <window.Icons.X />
                                                            </button>
                                                        </div>
                                                    ))}
                                                </div>
                                                {prequoteFields.length > 0 && (
                                                    <div className="bg-white border border-dashed border-gray-300 rounded-lg p-3">
                                                        {outcomeDraft.conditions.map((c, idx) => (
                                                            <div key={idx} className="flex gap-2 items-center mb-1">
                                                                <select
                                                                    value={c.field_key}
                                                                    onChange={(e) => updateOutcomeCondition(idx, 'field_key', e.target.value)}
                                                                    className={`${inputCls} text-xs py-1`}
                                                                >
                                                                    <option value="">If field...</option>
                                                                    {prequoteFields.map(pf => (
                                                                        <option key={pf.field_key} value={pf.field_key}>{pf.label}</option>
                                                                    ))}
                                                                </select>
                                                                <span className="text-xs text-gray-400">=</span>
                                                                <select
                                                                    value={c.value}
                                                                    onChange={(e) => updateOutcomeCondition(idx, 'value', e.target.value)}
                                                                    className={`${inputCls} text-xs py-1`}
                                                                >
                                                                    <option value="">value...</option>
                                                                    {(prequoteFields.find(pf => pf.field_key === c.field_key)?.options || []).map(o => (
                                                                        <option key={o.value} value={o.value}>{o.label}</option>
                                                                    ))}
                                                                </select>
                                                                {outcomeDraft.conditions.length > 1 && (
                                                                    <button type="button" onClick={() => removeOutcomeCondition(idx)} className="text-gray-400 hover:text-red-500">
                                                                        <window.Icons.X />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        ))}
                                                        <button type="button" onClick={addOutcomeCondition} className="text-xs text-indigo-600 hover:text-indigo-800 font-medium block mb-2">
                                                            + Add condition
                                                        </button>
                                                        <input
                                                            type="text"
                                                            value={outcomeDraft.result_title}
                                                            onChange={(e) => setOutcomeDraft(prev => ({ ...prev, result_title: e.target.value }))}
                                                            className={`${inputCls} text-sm mb-2`}
                                                            placeholder="Result shown to customer, e.g. Comprehensive"
                                                        />
                                                        <input
                                                            type="text"
                                                            value={outcomeDraft.result_description}
                                                            onChange={(e) => setOutcomeDraft(prev => ({ ...prev, result_description: e.target.value }))}
                                                            className={`${inputCls} text-sm mb-2`}
                                                            placeholder="Optional extra context shown with the result"
                                                        />
                                                        <p className="text-xs text-gray-500 mb-1">Indicative premium for this result (optional):</p>
                                                        <select
                                                            value={outcomeDraft.premium_calc_type}
                                                            onChange={(e) => setOutcomeDraft(prev => ({ ...prev, premium_calc_type: e.target.value }))}
                                                            className={`${inputCls} text-sm mb-2`}
                                                        >
                                                            <option value="">No premium -- just show the result</option>
                                                            <option value="percentage_of_field">Percentage of a field's value (e.g. Comprehensive)</option>
                                                            <option value="flat_fee">Flat fee (e.g. Third Party)</option>
                                                        </select>
                                                        {outcomeDraft.premium_calc_type === 'percentage_of_field' && (
                                                            <div className="flex gap-2 items-center mb-2">
                                                                <select
                                                                    value={outcomeDraft.rate_field_key}
                                                                    onChange={(e) => setOutcomeDraft(prev => ({ ...prev, rate_field_key: e.target.value }))}
                                                                    className={`${inputCls} text-sm`}
                                                                >
                                                                    <option value="">Base value field...</option>
                                                                    {prequoteFields.filter(pf => pf.field_type === 'number').map(pf => (
                                                                        <option key={pf.field_key} value={pf.field_key}>{pf.label}</option>
                                                                    ))}
                                                                </select>
                                                                <input
                                                                    type="number"
                                                                    step="0.01"
                                                                    value={outcomeDraft.base_rate_percent}
                                                                    onChange={(e) => setOutcomeDraft(prev => ({ ...prev, base_rate_percent: e.target.value }))}
                                                                    className={`${inputCls} text-sm w-28 flex-shrink-0`}
                                                                    placeholder="Rate %, e.g. 4"
                                                                />
                                                            </div>
                                                        )}
                                                        {outcomeDraft.premium_calc_type === 'flat_fee' && (
                                                            <input
                                                                type="number"
                                                                step="0.01"
                                                                value={outcomeDraft.flat_fee}
                                                                onChange={(e) => setOutcomeDraft(prev => ({ ...prev, flat_fee: e.target.value }))}
                                                                className={`${inputCls} text-sm mb-2`}
                                                                placeholder="Flat fee, KES"
                                                            />
                                                        )}
                                                        <button type="button" onClick={handleAddOutcome} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition text-sm">
                                                            Add result rule
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    ) : (
                                        <p className="text-sm text-gray-500 italic">Save this product first, then reopen it to add pre-quote fields.</p>
                                    )}
                                </div>
                            )}
                            {!formData.requires_quote && (
                                <div className="mb-4">
                                    <label className={labelCls}>
                                        Topline Figures <span className="text-xs text-gray-400">(the big numbers shown on the product page — add as many as this product actually has: Cancer Cover, Dermatology Cover, Last Expense Cover, whatever applies)</span>
                                    </label>
                                    {renderFigures(toplineFigures, updateFigure, addFigure, removeFigure)}
                                </div>
                            )}
                            {!formData.requires_quote && (
                                <div>
                                    <label className={labelCls}>
                                        Price by age band <span className="text-xs text-gray-400">(optional — only needed when this exact option's premium changes by age, like Malkia Cover. Leave empty to just use the Indicative Premium above for everyone)</span>
                                    </label>
                                    {renderPriceBands(priceBands, updatePriceBand, addPriceBand, removePriceBand)}
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className="border-t pt-5">
                            <h4 className="font-semibold text-gray-800 mb-3">Investment details</h4>
                            <div className="mb-4">
                                <label className={labelCls}>
                                    This Option's Name <span className="text-xs text-gray-400">(optional — shown on the options switcher next to your other options. Leave blank to just show "Option 1")</span>
                                </label>
                                <input type="text" value={formData.option_label}
                                    onChange={(e) => handleChange('option_label', e.target.value)} className={inputCls}
                                    placeholder='e.g., Growth Plan' />
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
                                <div>
                                    <label className={labelCls}>Fund Type *</label>
                                    <select
                                        value={formData.fund_type}
                                        onChange={(e) => handleChange('fund_type', e.target.value)}
                                        className={inputCls}
                                        required
                                    >
                                        {window.FUND_TYPES.map(f => (
                                            <option key={f.value} value={f.value}>{f.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelCls}>Risk Level</label>
                                    <select
                                        value={formData.risk_level}
                                        onChange={(e) => handleChange('risk_level', e.target.value)}
                                        className={inputCls}
                                    >
                                        {window.RISK_LEVELS.map(r => (
                                            <option key={r.value} value={r.value}>{r.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <div>
                                    <label className={labelCls}>Management Fee (% p.a.)</label>
                                    <input type="number" step="0.01" value={formData.management_fee}
                                        onChange={(e) => handleChange('management_fee', e.target.value)} className={inputCls} />
                                </div>
                                <div>
                                    <label className={labelCls}>Custodian</label>
                                    <input type="text" value={formData.custodian}
                                        onChange={(e) => handleChange('custodian', e.target.value)} className={inputCls} />
                                </div>
                                <div>
                                    <label className={labelCls}>Inception Date</label>
                                    <input type="date" value={formData.inception_date}
                                        onChange={(e) => handleChange('inception_date', e.target.value)} className={inputCls} />
                                </div>
                                <div>
                                    <label className={labelCls}>Figures As Of</label>
                                    <input type="date" value={formData.performance_as_of}
                                        onChange={(e) => handleChange('performance_as_of', e.target.value)} className={inputCls} />
                                </div>
                            </div>
                            <div>
                                <label className={labelCls}>
                                    Topline Figures <span className="text-xs text-gray-400">(the big numbers shown on the fund page — Indicative Return, Minimum Investment, 1-Year Return, 3-Year Return, whatever applies)</span>
                                </label>
                                {renderFigures(toplineFigures, updateFigure, addFigure, removeFigure)}
                            </div>
                        </div>
                    )}

                    {/* Key features */}
                    <div className="border-t pt-5">
                        <div className="flex items-center justify-between mb-3">
                            <h4 className="font-semibold text-gray-800">
                                {formData.vertical === 'insurance' ? "What's covered" : 'Fund facts'}
                            </h4>
                            <button type="button" onClick={addFeature} className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                                + Add feature
                            </button>
                        </div>
                        <div className="space-y-4">
                            {keyFeatures.map((feature, idx) => (
                                <div key={idx} className="border border-gray-200 rounded-lg p-4 bg-gray-50">
                                    <div className="flex gap-2 mb-2">
                                        <input
                                            type="text"
                                            value={feature.title}
                                            onChange={(e) => updateFeature(idx, 'title', e.target.value)}
                                            className={inputCls}
                                            placeholder="Title (e.g., Inpatient cover up to full limit)"
                                        />
                                        <button type="button" onClick={() => removeFeature(idx)} className="px-3 text-gray-400 hover:text-red-500 flex-shrink-0">
                                            <window.Icons.X />
                                        </button>
                                    </div>
                                    <textarea
                                        value={feature.description}
                                        onChange={(e) => updateFeature(idx, 'description', e.target.value)}
                                        className={inputCls}
                                        rows={2}
                                        placeholder="Description (e.g., Full access to medical facilities within the Kilele Preferred Provider Network nationwide.)"
                                    />
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Options (variants) -- only once the product exists */}
                    {isEdit ? (
                        <div className="border-t pt-5">
                            <div className="flex items-center justify-between mb-3">
                                <div>
                                    <h4 className="font-semibold text-gray-800">Options</h4>
                                    <p className="text-xs text-gray-500">
                                        e.g. age bands, cover tiers. The details above are shown as the first/default option; add more here.
                                    </p>
                                </div>
                                <button type="button" onClick={addVariant} className="text-sm text-indigo-600 hover:text-indigo-800 font-medium">
                                    + Add option
                                </button>
                            </div>
                            <div className="space-y-4">
                                {variants.map((v) => (
                                    <div key={v._key} className="border border-gray-200 rounded-lg p-4 bg-gray-50 space-y-3">
                                        <div className="flex gap-2">
                                            <input
                                                type="text"
                                                value={v.label}
                                                onChange={(e) => updateVariant(v._key, 'label', e.target.value)}
                                                className={inputCls}
                                                placeholder="Option label, e.g. Age 18-25"
                                            />
                                            <button type="button" onClick={() => removeVariant(v._key)} className="px-3 text-gray-400 hover:text-red-500 flex-shrink-0">
                                                <window.Icons.Trash />
                                            </button>
                                        </div>

                                        {formData.vertical === 'insurance' ? (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                <div>
                                                    <label className={labelCls}>Premium Frequency</label>
                                                    <select
                                                        value={v.premium_frequency}
                                                        onChange={(e) => updateVariant(v._key, 'premium_frequency', e.target.value)}
                                                        className={inputCls}
                                                    >
                                                        {window.PREMIUM_FREQUENCIES.map(f => (
                                                            <option key={f.value} value={f.value}>{f.label}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                {!v.requires_quote && (
                                                    <div>
                                                        <label className={labelCls}>Indicative Premium (KES)</label>
                                                        <input type="number" step="0.01" value={v.indicative_premium}
                                                            onChange={(e) => updateVariant(v._key, 'indicative_premium', e.target.value)} className={inputCls} />
                                                    </div>
                                                )}
                                            </div>
                                        ) : (
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                <div>
                                                    <label className={labelCls}>Risk Level</label>
                                                    <select
                                                        value={v.risk_level}
                                                        onChange={(e) => updateVariant(v._key, 'risk_level', e.target.value)}
                                                        className={inputCls}
                                                    >
                                                        {window.RISK_LEVELS.map(r => (
                                                            <option key={r.value} value={r.value}>{r.label}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className={labelCls}>Management Fee (% p.a.)</label>
                                                    <input type="number" step="0.01" value={v.management_fee}
                                                        onChange={(e) => updateVariant(v._key, 'management_fee', e.target.value)} className={inputCls} />
                                                </div>
                                            </div>
                                        )}

                                        {formData.vertical === 'insurance' && (
                                            <label className="flex items-center gap-2 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={v.requires_quote}
                                                    onChange={(e) => updateVariant(v._key, 'requires_quote', e.target.checked)}
                                                    className="w-4 h-4 text-indigo-600 rounded focus:ring-2 focus:ring-indigo-500"
                                                />
                                                <span className="text-sm font-medium text-gray-700">Requires a personalized quote for this option</span>
                                            </label>
                                        )}

                                        {!(formData.vertical === 'insurance' && v.requires_quote) && (
                                            <div>
                                                <label className={labelCls}>Topline Figures for this option</label>
                                                {renderFigures(
                                                    v.figures,
                                                    (idx, field, value) => updateVariantFigure(v._key, idx, field, value),
                                                    () => addVariantFigure(v._key),
                                                    (idx) => removeVariantFigure(v._key, idx)
                                                )}
                                            </div>
                                        )}

                                        {formData.vertical === 'insurance' && !v.requires_quote && (
                                            <div>
                                                <label className={labelCls}>
                                                    Price by age band <span className="text-xs text-gray-400">(optional, same as above — leave empty to just use this option's Indicative Premium for everyone)</span>
                                                </label>
                                                {renderPriceBands(
                                                    v.priceBands,
                                                    (idx, field, value) => updateVariantPriceBand(v._key, idx, field, value),
                                                    () => addVariantPriceBand(v._key),
                                                    (idx) => removeVariantPriceBand(v._key, idx)
                                                )}
                                            </div>
                                        )}
                                    </div>
                                ))}
                                {variants.length === 0 && (
                                    <p className="text-sm text-gray-500 italic">No additional options yet — the details above are all that's shown.</p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="border-t pt-5">
                            <p className="text-sm text-gray-500 italic">Save the product first, then reopen it to add options, a hero image, or documents.</p>
                        </div>
                    )}

                    {/* Media & documents -- only once the product exists */}
                    {isEdit && (
                        <div className="border-t pt-5 space-y-5">
                            <div>
                                <h4 className="font-semibold text-gray-800 mb-3">Hero image</h4>
                                <div className="space-y-2 mb-3">
                                    {mediaList.map(m => (
                                        <div key={m.id} className="flex items-center gap-3 bg-gray-50 rounded-lg p-2">
                                            <img src={m.image_url} alt="" className="w-12 h-12 rounded object-cover border border-gray-200" />
                                            <span className="text-xs text-gray-600 truncate flex-1">{m.image_url}</span>
                                            <button type="button" onClick={() => handleDeleteImage(m.id)} className="text-gray-400 hover:text-red-500">
                                                <window.Icons.Trash />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                                <div className="flex gap-2 items-start">
                                    <div className="flex-1">
                                        <window.FileUploadField
                                            value={newImageUrl}
                                            onChange={setNewImageUrl}
                                            category="image"
                                            placeholder="https://example.com/hero.jpg"
                                        />
                                    </div>
                                    <button type="button" onClick={handleAddImage} className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition text-sm whitespace-nowrap">
                                        Add
                                    </button>
                                </div>
                            </div>

                            <div>
                                <h4 className="font-semibold text-gray-800 mb-3">Documents</h4>
                                <div className="space-y-2 mb-3">
                                    {documentList.map(d => (
                                        <div key={d.id} className="flex items-center gap-3 bg-gray-50 rounded-lg p-2">
                                            <span className="text-xs bg-gray-200 text-gray-600 px-2 py-1 rounded uppercase">{d.type}</span>
                                            <span className="text-sm text-gray-700 flex-1">{d.label}</span>
                                            <button type="button" onClick={() => handleDeleteDocument(d.id)} className="text-gray-400 hover:text-red-500">
                                                <window.Icons.Trash />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                                <div className="grid grid-cols-1 md:grid-cols-4 gap-2">
                                    <input
                                        type="text"
                                        value={newDoc.label}
                                        onChange={(e) => setNewDoc(prev => ({ ...prev, label: e.target.value }))}
                                        className={`${inputCls} md:col-span-1`}
                                        placeholder="Label, e.g. Policy brochure"
                                    />
                                    <div className="md:col-span-2">
                                        <window.FileUploadField
                                            value={newDoc.file_url}
                                            onChange={(url) => setNewDoc(prev => ({ ...prev, file_url: url }))}
                                            category="document"
                                            placeholder="https://example.com/brochure.pdf"
                                        />
                                    </div>
                                    <select
                                        value={newDoc.type}
                                        onChange={(e) => setNewDoc(prev => ({ ...prev, type: e.target.value }))}
                                        className={inputCls}
                                    >
                                        {window.DOCUMENT_TYPES.map(t => (
                                            <option key={t.value} value={t.value}>{t.label}</option>
                                        ))}
                                    </select>
                                </div>
                                <button type="button" onClick={handleAddDocument} className="mt-2 px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition text-sm">
                                    Add document
                                </button>
                            </div>
                        </div>
                    )}

                    {error && (
                        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
                            {error}
                        </div>
                    )}

                    <div className="flex gap-3 pt-2 border-t">
                        <button
                            type="button"
                            onClick={onClose}
                            className="flex-1 px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 transition"
                        >
                            {isEdit ? 'Close' : 'Cancel'}
                        </button>
                        <button
                            type="submit"
                            disabled={saving || !formData.partner_id}
                            className="flex-1 px-4 py-2 bg-gradient-to-r from-indigo-500 to-purple-600 text-white rounded-lg hover:opacity-90 transition disabled:opacity-50"
                        >
                            {saving ? 'Saving...' : (isEdit ? 'Update Product' : 'Create Product')}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};
