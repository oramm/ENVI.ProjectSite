import React, { useEffect, useState } from "react";
import { Badge, Button, Card, CloseButton, Spinner } from "../View/ui";
import { Link } from "react-router-dom";
import {
    PersonData,
    PersonProfileEducationV2Record,
    PersonProfileExperienceV2Record,
    PersonProfileSkillV2Record,
    PersonProfileV2Record,
} from "../../Typings/bussinesTypes";
import {
    fetchPersonProfileEducations,
    fetchPersonProfileExperiences,
    fetchPersonProfileSkills,
    fetchPersonProfileV2,
} from "./personsV2Helpers";

function formatDateRange(dateFrom?: string, dateTo?: string, isCurrent?: boolean): string {
    const fmt = (d: string) => {
        try {
            return new Date(d).toLocaleDateString("pl-PL", { year: "numeric", month: "short" });
        } catch {
            return d;
        }
    };
    const from = dateFrom ? fmt(dateFrom) : "";
    const to = isCurrent ? "obecnie" : dateTo ? fmt(dateTo) : "";
    if (from && to) return `${from} - ${to}`;
    if (from) return `od ${from}`;
    if (to) return `do ${to}`;
    return "";
}

function ProfileHeader({ profile }: { profile: PersonProfileV2Record }) {
    return (
        <>
            {profile.headline && <h6 className="tw-mb-1">{profile.headline}</h6>}
            {profile.summary && <p className="tw-text-ps-text-secondary tw-text-ps-sm tw-mb-2">{profile.summary}</p>}
        </>
    );
}

export function renderPersonProfilePanelSkillItem(skill: PersonProfileSkillV2Record) {
    return (
        <div key={skill.id} className="tw-mr-2 tw-mb-2">
            <Badge bg="secondary" className="tw-mr-1">
                {skill._skill?.name || `Skill #${skill.skillId}`}
                {skill.levelCode && <span className="tw-ml-1 tw-opacity-75">({skill.levelCode})</span>}
            </Badge>
            {skill._skill?.description && <div className="tw-text-ps-text-secondary tw-text-ps-sm tw-mt-1">{skill._skill.description}</div>}
        </div>
    );
}

function SkillsList({ skills }: { skills: PersonProfileSkillV2Record[] }) {
    if (!skills || skills.length === 0) return null;
    return (
        <div className="tw-mb-4">
            <strong className="tw-text-ps-sm">Specjalizacje</strong>
            <div className="tw-mt-1 tw-flex tw-flex-wrap">{skills.map(renderPersonProfilePanelSkillItem)}</div>
        </div>
    );
}

function ExperienceList({ experiences }: { experiences: PersonProfileExperienceV2Record[] }) {
    if (!experiences || experiences.length === 0) return null;
    return (
        <div className="tw-mb-4">
            <strong className="tw-text-ps-sm">Doswiadczenie</strong>
            {experiences.map((exp) => (
                <div key={exp.id} className="tw-mt-1 tw-text-ps-sm">
                    <div>
                        <strong>{exp.positionName}</strong>
                        {exp.organizationName && <span className="tw-text-ps-text-secondary"> - {exp.organizationName}</span>}
                    </div>
                    <div className="tw-text-ps-text-secondary">{formatDateRange(exp.dateFrom, exp.dateTo, exp.isCurrent)}</div>
                    {exp.description && <div className="tw-mt-1">{exp.description}</div>}
                </div>
            ))}
        </div>
    );
}

function EducationList({ educations }: { educations: PersonProfileEducationV2Record[] }) {
    if (!educations || educations.length === 0) return null;
    return (
        <div className="tw-mb-4">
            <strong className="tw-text-ps-sm">Wyksztalcenie</strong>
            {educations.map((edu) => (
                <div key={edu.id} className="tw-mt-1 tw-text-ps-sm">
                    <div>
                        <strong>{edu.schoolName}</strong>
                        {edu.degreeName && <span className="tw-text-ps-text-secondary"> - {edu.degreeName}</span>}
                    </div>
                    {edu.fieldOfStudy && <div>{edu.fieldOfStudy}</div>}
                    <div className="tw-text-ps-text-secondary">{formatDateRange(edu.dateFrom, edu.dateTo)}</div>
                </div>
            ))}
        </div>
    );
}

type PersonProfilePanelProps = {
    person: PersonData;
    onClose: () => void;
};

export default function PersonProfilePanel({ person, onClose }: PersonProfilePanelProps) {
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [profile, setProfile] = useState<PersonProfileV2Record | null>(null);
    const [skills, setSkills] = useState<PersonProfileSkillV2Record[]>([]);
    const [experiences, setExperiences] = useState<PersonProfileExperienceV2Record[]>([]);
    const [educations, setEducations] = useState<PersonProfileEducationV2Record[]>([]);

    useEffect(() => {
        let cancelled = false;
        setIsLoading(true);
        setError(null);

        Promise.all([
            fetchPersonProfileV2(person.id),
            fetchPersonProfileSkills(person.id),
            fetchPersonProfileExperiences(person.id),
            fetchPersonProfileEducations(person.id),
        ])
            .then(([profileResult, skillsResult, experiencesResult, educationsResult]) => {
                if (!cancelled) {
                    setProfile(profileResult);
                    setSkills(skillsResult);
                    setExperiences(experiencesResult);
                    setEducations(educationsResult);
                    setIsLoading(false);
                }
            })
            .catch((err) => {
                if (!cancelled) {
                    setError(err instanceof Error ? err.message : String(err));
                    setIsLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [person.id]);

    return (
        <Card className="tw-h-full">
            <Card.Header className="tw-flex tw-justify-between tw-items-center">
                <strong>
                    {person.name} {person.surname}
                </strong>
                <CloseButton onClick={onClose} />
            </Card.Header>
            <Card.Body className="tw-overflow-y-auto">
                {isLoading && (
                    <div className="tw-text-center tw-py-4">
                        <Spinner animation="border" size="sm" />
                    </div>
                )}
                {error && <div className="tw-text-ps-danger tw-text-ps-sm">{error}</div>}
                {!isLoading && !error && !profile && <p className="tw-text-ps-text-secondary tw-text-ps-sm">Brak profilu</p>}
                {!isLoading && !error && profile && (
                    <>
                        <ProfileHeader profile={profile} />
                        <SkillsList skills={skills} />
                        <ExperienceList experiences={experiences} />
                        <EducationList educations={educations} />
                        <div className="tw-mt-4 tw-text-right">
                            <Button as={Link as any} to={`/person/${person.id}`} variant="outline-primary" size="sm">
                                Pelny profil -&gt;
                            </Button>
                        </div>
                    </>
                )}
            </Card.Body>
        </Card>
    );
}
