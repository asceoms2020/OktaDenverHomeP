import React, { useState, useEffect } from 'react';
import styled from 'styled-components';
import { getAuthenticatedClient } from '../lib/supabaseClient';
import { useAuth } from '../context/AuthContext';
import { OKTA_CHAPTERS } from '../constants/oktaChapters';
import { useLanguage } from '../context/LanguageContext';

const Overlay = styled.div`
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  overflow-y: auto;
  padding: 2rem 1rem;
  z-index: 9999;
`;

const ModalContainer = styled.div`
  background: white;
  padding: 2rem;
  border-radius: 12px;
  width: 100%;
  max-width: 500px;
  margin: auto;
  position: relative;
  box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
`;

const Title = styled.h2`
  margin-top: 0;
  margin-bottom: 1.5rem;
  text-align: center;
  color: #333;
`;

const Form = styled.form`
  display: flex;
  flex-direction: column;
  gap: 1rem;
`;

const FormGroup = styled.div`
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
`;

const Label = styled.label`
  font-size: 0.9rem;
  color: #555;
  font-weight: 500;
`;

const Input = styled.input`
  padding: 0.75rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 1rem;
  &:focus {
    outline: none;
    border-color: #007bff;
  }
`;

const Select = styled.select`
  padding: 0.75rem;
  border: 1px solid #ddd;
  border-radius: 6px;
  font-size: 1rem;
  background-color: white;
  &:focus {
    outline: none;
    border-color: #007bff;
  }
`;

const Button = styled.button`
  padding: 0.75rem;
  background-color: #007bff;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 1rem;
  cursor: pointer;
  transition: background-color 0.2s;
  margin-top: 1rem;

  &:hover {
    background-color: #0056b3;
  }

  &:disabled {
    background-color: #ccc;
    cursor: not-allowed;
  }
`;

const CloseButton = styled.button`
  position: absolute;
  top: 1rem;
  right: 1rem;
  background: none;
  border: none;
  font-size: 1.5rem;
  cursor: pointer;
  color: #666;
  display: ${props => props.$force ? 'none' : 'block'};
  
  &:hover {
    color: #333;
  }
`;

const Message = styled.p`
  text-align: center;
  margin-top: 1rem;
  font-size: 0.9rem;
  color: ${props => props.$error ? 'red' : 'green'};
`;

const CheckboxGroup = styled.div`
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.5rem 0;
`;

const ProfileEditModal = ({ isOpen, onClose, force = false }) => {
  const { user, fetchUserProfile } = useAuth();
  const { language } = useLanguage();
  const isKo = language === 'ko';
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [isError, setIsError] = useState(false);

  const [formData, setFormData] = useState({
    full_name_ko: '',
    full_name_en: '',
    gender: '',
    phone_number: '',
    kakaotalk_id: '',
    is_okta_member: false,
    okta_chapter_country: '',
    okta_chapter_city: '',
    member_type: '',
    job_title: '',
    company_name: ''
  });

  const cities = formData.okta_chapter_country ? OKTA_CHAPTERS[formData.okta_chapter_country] || [] : [];

  useEffect(() => {
    if (isOpen && user) {
      fetchProfile();
    }
  }, [isOpen, user]);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const authClient = getAuthenticatedClient();
      const { data, error } = await authClient
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      if (error && error.code !== 'PGRST116') throw error;

      if (data) {
        setFormData({
          full_name_ko: data.full_name_ko || '',
          full_name_en: data.full_name_en || '',
          gender: data.gender || '',
          phone_number: data.phone_number || '',
          kakaotalk_id: data.kakaotalk_id || '',
          is_okta_member: data.is_okta_member || false,
          okta_chapter_country: data.okta_chapter_country || '',
          okta_chapter_city: data.okta_chapter_city || '',
          member_type: data.member_type || '',
          job_title: data.job_title || '',
          company_name: data.company_name || ''
        });
      }
    } catch (err) {
      console.error('Error fetching profile:', err);
      // Don't show error to user, just let them enter new data
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;

    if (name === 'okta_chapter_country') {
      setFormData(prev => ({
        ...prev,
        [name]: value,
        okta_chapter_city: ''
      }));
    } else {
      setFormData(prev => ({
        ...prev,
        [name]: type === 'checkbox' ? checked : value
      }));
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    setIsError(false);

    try {
      const authClient = getAuthenticatedClient();
      // profiles 행은 보통 가입 시 handle_new_user 트리거가 생성함 → 우선 UPDATE.
      // (upsert 는 INSERT 문으로 실행돼 예전엔 INSERT 정책 부재로 거부됐음)
      const { data: updated, error } = await authClient
        .from('profiles')
        .update({
          ...formData,
          updated_at: new Date()
        })
        .eq('id', user.id)
        .select('id');

      if (error) throw error;

      // 트리거가 행을 못 만든 예외 상황: 본인 행이 없으면 INSERT 폴백
      // (profiles_insert_self 정책: insert with check id = auth.uid())
      if (!updated || updated.length === 0) {
        const { error: insertError } = await authClient
          .from('profiles')
          .insert({
            id: user.id,
            email: user.email || null,
            ...formData,
            updated_at: new Date()
          });
        if (insertError) throw insertError;
      }

      setMessage(isKo ? '프로필이 성공적으로 업데이트되었습니다.' : 'Your profile has been updated successfully.');

      // Update local profile state
      await fetchUserProfile(user.id);

      setTimeout(() => {
        if (!force) {
          onClose();
        } else {
          setMessage(null);
          window.location.reload();
        }
      }, 1000);
    } catch (err) {
      setMessage(err.message || (isKo ? '프로필 업데이트 중 오류가 발생했습니다.' : 'An error occurred while updating your profile.'));
      setIsError(true);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleOverlayClick = (e) => {
    if (!force) {
      onClose();
    }
  };

  return (
    <Overlay onClick={handleOverlayClick}>
      <ModalContainer onClick={e => e.stopPropagation()}>
        <CloseButton onClick={onClose} $force={force}>&times;</CloseButton>
        <Title>
          {force
            ? (isKo ? '회원가입 완료를 위해 정보를 입력해주세요' : 'Please complete your profile to continue')
            : (isKo ? '내 정보 수정' : 'Edit Profile')}
        </Title>
        <Form onSubmit={handleSubmit}>
          <FormGroup>
            <Label>{isKo ? '이름 (한글)' : 'Name (Korean)'} *</Label>
            <Input
              name="full_name_ko"
              placeholder="홍길동"
              value={formData.full_name_ko}
              onChange={handleChange}
              required
            />
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '이름 (영문)' : 'Name (English)'} *</Label>
            <Input
              name="full_name_en"
              placeholder="Gil-Dong Hong"
              value={formData.full_name_en}
              onChange={handleChange}
              required
            />
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '성별' : 'Gender'}{force ? ' *' : ''}</Label>
            <Select
              name="gender"
              value={formData.gender}
              onChange={handleChange}
              required={force}
            >
              <option value="">{isKo ? '선택하세요' : 'Select'}</option>
              <option value="male">{isKo ? '남' : 'Male'}</option>
              <option value="female">{isKo ? '여' : 'Female'}</option>
              <option value="other">{isKo ? '기타' : 'Other'}</option>
            </Select>
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '핸드폰 번호 (국가번호 포함)' : 'Phone Number (with country code)'}</Label>
            <Input
              name="phone_number"
              placeholder="+1 123-456-7890"
              value={formData.phone_number}
              onChange={handleChange}
              required
            />
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '카카오톡 ID' : 'KakaoTalk ID'}</Label>
            <Input
              name="kakaotalk_id"
              placeholder={isKo ? '카카오톡 ID 입력' : 'Enter your KakaoTalk ID'}
              value={formData.kakaotalk_id}
              onChange={handleChange}
            />
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '회원 구분' : 'Membership Type'}</Label>
            <Select
              name="member_type"
              value={formData.member_type}
              onChange={handleChange}
            >
              <option value="">{isKo ? '선택하세요' : 'Select'}</option>
              <option value="regular">{isKo ? 'OKTA 정회원' : 'OKTA Regular Member'}</option>
              <option value="next_gen">{isKo ? 'OKTA 차세대회원' : 'OKTA Next Generation Member'}</option>
              <option value="non_member">{isKo ? '비회원' : 'Non-member'}</option>
            </Select>
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '직책' : 'Job Title'}</Label>
            <Input
              name="job_title"
              placeholder={isKo ? '예: 대표이사, 이사, 매니저' : 'e.g., CEO, Director, Manager'}
              value={formData.job_title}
              onChange={handleChange}
            />
          </FormGroup>

          <FormGroup>
            <Label>{isKo ? '회사명' : 'Company Name'}</Label>
            <Input
              name="company_name"
              placeholder={isKo ? '소속 회사명' : 'Your company name'}
              value={formData.company_name}
              onChange={handleChange}
            />
          </FormGroup>

          {(formData.member_type === 'regular' || formData.member_type === 'next_gen') && (
            <>
              <FormGroup>
                <Label>{isKo ? '소속 지회 (국가)' : 'Chapter Country'}</Label>
                <Select
                  name="okta_chapter_country"
                  value={formData.okta_chapter_country}
                  onChange={handleChange}
                  required={formData.member_type === 'regular' || formData.member_type === 'next_gen'}
                >
                  <option value="">{isKo ? '국가를 선택하세요' : 'Select a country'}</option>
                  {Object.keys(OKTA_CHAPTERS).map(country => (
                    <option key={country} value={country}>{country}</option>
                  ))}
                </Select>
              </FormGroup>
              <FormGroup>
                <Label>{isKo ? '소속 지회 (도시)' : 'Chapter City'}</Label>
                <Select
                  name="okta_chapter_city"
                  value={formData.okta_chapter_city}
                  onChange={handleChange}
                  required={formData.member_type === 'regular' || formData.member_type === 'next_gen'}
                  disabled={!formData.okta_chapter_country}
                >
                  <option value="">
                    {formData.okta_chapter_country
                      ? (isKo ? '도시를 선택하세요' : 'Select a city')
                      : (isKo ? '국가를 먼저 선택하세요' : 'Select a country first')}
                  </option>
                  {cities.map(city => (
                    <option key={city} value={city}>{city}</option>
                  ))}
                </Select>
              </FormGroup>
            </>
          )}

          <Button type="submit" disabled={loading}>
            {loading ? (isKo ? '저장 중...' : 'Saving...') : (isKo ? '저장하기' : 'Save')}
          </Button>
        </Form>
        {message && <Message $error={isError}>{message}</Message>}
      </ModalContainer>
    </Overlay>
  );
};

export default ProfileEditModal;
