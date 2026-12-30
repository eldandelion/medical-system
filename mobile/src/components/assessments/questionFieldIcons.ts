import type { ScaleQuestion } from '../../api/intakeApi';

export const getFieldLeadingIcon = (question: ScaleQuestion): string => {
  if (question.icon) {
    return question.icon;
  }

  const id = question.id.toLowerCase();
  const text = question.text.toLowerCase();

  // Contact / Phone
  if (id.includes('phone') || text.includes('电话') || text.includes('手机') || text.includes('联系方式')) {
    return 'phone';
  }
  // Name
  if (id.includes('name') || text.includes('姓名')) {
    return 'person';
  }
  // Student ID
  if (id.includes('student_number') || id.includes('studentno') || text.includes('学号')) {
    return 'badge';
  }
  // Class / Major / College / School
  if (id.includes('class') || id.includes('major') || text.includes('班级') || text.includes('专业') || text.includes('学院')) {
    return 'school';
  }
  // Height
  if (id.includes('height') || text.includes('身高')) {
    return 'height';
  }
  // Weight
  if (id.includes('weight') || text.includes('体重')) {
    return 'monitor_weight';
  }
  // Age
  if (id.includes('age') || text.includes('年龄') || text.includes('周岁')) {
    return 'cake';
  }
  // Alcohol
  if (id.includes('alcohol') || text.includes('喝酒') || text.includes('饮酒')) {
    return 'liquor';
  }
  // Smoking count
  if (id.includes('cigs') || text.includes('抽烟') || text.includes('吸烟')) {
    return 'smoking_rooms';
  }
  // History / Years
  if (id.includes('years') || text.includes('持续') || text.includes('年数')) {
    return 'history';
  }
  // Exercise / Fitness
  if (id.includes('exercise') || text.includes('锻炼') || text.includes('运动')) {
    return 'directions_run';
  }
  // Sedentary / Sitting
  if (id.includes('sedentary') || text.includes('坐姿') || text.includes('久坐')) {
    return 'chair';
  }
  // Hospital / Clinic / Medical / Date
  if (id.includes('clinic') || text.includes('门诊') || text.includes('就诊') || text.includes('时间') || text.includes('日期')) {
    return 'calendar_month';
  }
  // Menstruation / Female
  if (text.includes('月经') || text.includes('女性')) {
    return 'female';
  }

  // Fallback based on question type
  if (question.type === 'number') {
    return 'pin';
  }
  return 'edit_note';
};
