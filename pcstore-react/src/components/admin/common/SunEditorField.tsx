import React, { useEffect, useRef } from 'react';
import suneditor, { plugins } from 'suneditor';
import 'suneditor/css/editor';
import 'suneditor/css/contents';
import { FormField, getFieldBorderClass } from '../../common/FormField';
import { uploadImage, validateImageFile } from '../../../services/imgbbService';

export interface SunEditorFieldProps {
    label?: React.ReactNode;
    required?: boolean;
    value: string;
    onChange: (html: string) => void;
    onBlur?: () => void;
    placeholder?: string;
    height?: string;
    minHeight?: string;
    hint?: string;
    helperText?: string;
    error?: string;
    className?: string;
}

const EDITOR_PLUGINS = [
    plugins.font,
    plugins.fontSize,
    plugins.blockStyle,
    plugins.fontColor,
    plugins.backgroundColor,
    plugins.align,
    plugins.list_bulleted,
    plugins.list_numbered,
    plugins.lineHeight,
    plugins.blockquote,
    plugins.hr,
    plugins.table,
    plugins.link,
    plugins.image,
    plugins.video,
];

const EDITOR_BUTTON_LIST = [
    ['undo', 'redo'],
    '|',
    ['blockStyle', 'font', 'fontSize'],
    '|',
    ['bold', 'underline', 'italic', 'strike', 'removeFormat'],
    '|',
    ['fontColor', 'backgroundColor'],
    '|',
    ['align', 'list_bulleted', 'list_numbered', 'outdent', 'indent', 'lineHeight'],
    '|',
    ['blockquote', 'hr', 'table', 'link', 'image', 'video'],
    '|',
    ['fullScreen', 'codeView', 'preview'],
];

export const SunEditorField: React.FC<SunEditorFieldProps> = ({
    label,
    required,
    value,
    onChange,
    onBlur,
    placeholder = 'Nhập mô tả chi tiết sản phẩm...',
    height = '320px',
    minHeight = '240px',
    hint,
    helperText,
    error,
    className = '',
}) => {
    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const editorRef = useRef<SunEditor.Instance | null>(null);
    const onChangeRef = useRef(onChange);
    const onBlurRef = useRef(onBlur);
    const lastValueRef = useRef<string>(value || '');

    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;

    useEffect(() => {
        const target = textareaRef.current;
        if (!target) return;

        const instance = suneditor.create(target, {
            value: value || '',
            placeholder,
            width: '100%',
            height,
            minHeight,
            toolbar_sticky: -1,
            charCounter: true,
            plugins: EDITOR_PLUGINS,
            buttonList: EDITOR_BUTTON_LIST,
            image: {
                canResize: true,
                createFileInput: true,
                createUrlInput: true,
                allowMultiple: true,
            },
            events: {
                onChange: ({ data }) => {
                    const nextValue = data === '<p><br></p>' ? '' : data;
                    lastValueRef.current = nextValue;
                    onChangeRef.current(nextValue);
                },
                onBlur: () => {
                    onBlurRef.current?.();
                },
                onImageUploadBefore: async ({ $, info }) => {
                    const files = info?.files;
                    if (!files || files.length === 0) {
                        return true;
                    }

                    const fileArray = Array.from(files);
                    try {
                        $.ui.showLoading();
                        for (const file of fileArray) {
                            const validation = validateImageFile(file, 32);
                            if (!validation.valid) {
                                $.ui.alertOpen(validation.error || 'Tệp ảnh không hợp lệ', 'error');
                                continue;
                            }
                            const uploadedUrl = await uploadImage(file);
                            const altAttr = (info.alt || file.name || '').replace(/"/g, '&quot;');
                            const widthStyle = info.inputWidth ? ` style="width: ${info.inputWidth};"` : '';
                            $.html.insert(
                                `<p><img src="${uploadedUrl}" alt="${altAttr}"${widthStyle} /></p>`,
                                { skipCleaning: false }
                            );
                        }
                    } catch (err: any) {
                        $.ui.alertOpen(err?.message || 'Tải ảnh lên thất bại', 'error');
                    } finally {
                        $.ui.hideLoading();
                    }

                    return false;
                },
            },
        });

        editorRef.current = instance;
        lastValueRef.current = value || '';

        return () => {
            try {
                instance.destroy();
            } catch {
                // Ignore cleanup errors if DOM node was already removed
            }
            editorRef.current = null;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const instance = editorRef.current;
        if (!instance) return;

        const incoming = value || '';
        if (incoming !== lastValueRef.current) {
            lastValueRef.current = incoming;
            instance.$.html.set(incoming);
        }
    }, [value]);

    return (
        <div className={`pcstore-suneditor-field ${className}`}>
            <style>{`
                .pcstore-suneditor-field .sun-editor {
                    border: 0 !important;
                    font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif !important;
                }
                .pcstore-suneditor-field .sun-editor .se-toolbar {
                    background-color: #f8fafc !important;
                    outline: 0 !important;
                    border-bottom: 1px solid #e2e8f0 !important;
                    padding: 3px 6px !important;
                }
                .pcstore-suneditor-field .sun-editor .se-btn-tray {
                    padding: 0 !important;
                }
                .pcstore-suneditor-field .sun-editor .se-btn-module {
                    margin: 1px 0 !important;
                }
                .pcstore-suneditor-field .sun-editor .se-btn {
                    width: 28px !important;
                    height: 28px !important;
                    border-radius: 4px !important;
                }
                .pcstore-suneditor-field .sun-editor .se-resizing-bar {
                    background-color: #f8fafc !important;
                    border-top: 1px solid #e2e8f0 !important;
                    min-height: 24px !important;
                    padding: 2px 8px !important;
                }
                .pcstore-suneditor-field .sun-editor-editable {
                    font-family: Inter, ui-sans-serif, system-ui, -apple-system, sans-serif !important;
                    font-size: 14px !important;
                    color: #0f172a !important;
                }
            `}</style>
            <FormField
                label={label}
                required={required}
                error={error}
                hint={hint ?? helperText}
            >
                <div
                    aria-invalid={Boolean(error)}
                    className={`rounded-md overflow-hidden border transition-colors bg-white ${getFieldBorderClass(
                        Boolean(error),
                        { focusWithin: true }
                    )}`}
                >
                    <textarea ref={textareaRef} className="hidden" defaultValue={value || ''} />
                </div>
            </FormField>
        </div>
    );
};

export default SunEditorField;
