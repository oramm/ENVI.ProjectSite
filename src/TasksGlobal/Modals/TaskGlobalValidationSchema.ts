import type { Task } from '../../../Typings/bussinesTypes';
import * as Yup from 'yup';
import { commonFields } from '../../Contracts/ContractsList/ContractDetails/Tasks/Modals/TaskValidationSchema';

export function makeTaskGlobalValidationSchema(isEditing: boolean, initial?: Task) {
    return (
        Yup.object().shape({
            ...commonFields,
            deadline: isEditing && !initial?.deadline
                ? commonFields.deadline.nullable().transform((value, raw) => raw === '' ? null : value)
                : commonFields.deadline,
            status: isEditing && !initial?.status ? commonFields.status.notRequired() : commonFields.status,
            _owner: isEditing && !initial?._owner?.id ? commonFields._owner.notRequired() : commonFields._owner,
        })
    )
}